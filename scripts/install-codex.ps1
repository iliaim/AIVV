param(
  [ValidateSet("user", "project")]
  [string] $Scope = "user",
  [switch] $Force,
  [switch] $AgentsOnly,
  [string] $KeepBackups = "",
  [switch] $RemoveLegacyMethodology
)

$ErrorActionPreference = "Stop"

if ($AgentsOnly -and $RemoveLegacyMethodology) {
  throw "-AgentsOnly cannot be used with -RemoveLegacyMethodology"
}

$KeepBackupsSet = $PSBoundParameters.ContainsKey('KeepBackups')
$KeepBackupsCount = 0
if ($KeepBackupsSet) {
  if ($KeepBackups -notmatch '^[1-9][0-9]*$') {
    throw "-KeepBackups must be a positive integer (>= 1)"
  }
  $KeepBackupsCount = [int]$KeepBackups
}

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot = Split-Path -Parent $ScriptDir
# Use the installer's own requirements, including for an overridden source.
$RuntimeRootHelper = Join-Path $RepoRoot "plugin/.aivv/runtime-root.mjs"
$PluginSourceRoot = if ($env:AIVV_PLUGIN_SOURCE_ROOT) {
  $env:AIVV_PLUGIN_SOURCE_ROOT
} else {
  Join-Path $RepoRoot "plugin"
}

$RequiredSourceDirectories = @(
  "skills/aivv",
  "skills/aivv-fix",
  "skills/aivv-calibrate",
  "skills/aivv-view",
  "skills/methodology",
  ".aivv",
  "skills",
  "tools"
)
$RequiredSourceFiles = @(
  ".aivv/prompts/reviewer-role.md",
  ".aivv/prompts/investigator-role.md"
)
foreach ($RelativePath in $RequiredSourceDirectories) {
  $Source = Join-Path $PluginSourceRoot $RelativePath
  if (-not (Test-Path -LiteralPath $Source -PathType Container)) {
    throw "Missing AIVV source directory: $Source"
  }
}
foreach ($RelativePath in $RequiredSourceFiles) {
  $Source = Join-Path $PluginSourceRoot $RelativePath
  if (-not (Test-Path -LiteralPath $Source -PathType Leaf)) {
    throw "Missing AIVV source file: $Source"
  }
  if ((Get-Content -LiteralPath $Source -Raw).Contains("'''")) {
    throw "Cannot embed triple-single-quote sequence in TOML developer_instructions: $Source"
  }
}

function Test-AivvRuntime {
  param([string] $RuntimePath)

  & node $RuntimeRootHelper --preflight-install $RuntimePath | Out-Null
  if ($LASTEXITCODE -ne 0) {
    throw "AIVV runtime preflight failed for $RuntimePath"
  }
}

Test-AivvRuntime $PluginSourceRoot

if ($env:AIVV_CODEX_ROOT_OVERRIDE) {
  $CodexRoot = $env:AIVV_CODEX_ROOT_OVERRIDE
} elseif ($Scope -eq "project") {
  $ProjectRoot = (Get-Location).ProviderPath
  for ($Folder = $ProjectRoot; $Folder; $Folder = Split-Path -Parent $Folder) {
    if (Test-Path -LiteralPath (Join-Path $Folder "plugin/.aivv/runtime-root.mjs")) {
      throw "This is an AIVV checkout. Run -Scope project from the top folder of your own project."
    }
  }
  $CodexRoot = Join-Path $ProjectRoot ".codex"
} elseif ($env:CODEX_HOME) {
  $CodexRoot = $env:CODEX_HOME
} else {
  $CodexRoot = Join-Path $HOME ".codex"
}

$SkillsDest = Join-Path $CodexRoot "skills"
$AgentsDest = Join-Path $CodexRoot "agents"
$RuntimeDest = Join-Path $CodexRoot "aivv-runtime"

if ($AgentsOnly) {
  $ReplacementRelativePaths = @(
    "agents/aivv-reviewer.toml",
    "agents/aivv-investigator.toml"
  )
} else {
  $ReplacementRelativePaths = @(
    "skills/aivv",
    "skills/aivv-fix",
    "skills/aivv-calibrate",
    "skills/aivv-view",
    "skills/aivv-methodology",
    "aivv-runtime/.aivv",
    "aivv-runtime/skills",
    "aivv-runtime/tools",
    "agents/aivv-reviewer.toml",
    "agents/aivv-investigator.toml"
  )
}
$BackupRelativePaths = [System.Collections.Generic.List[string]]::new()
$Conflicts = [System.Collections.Generic.List[string]]::new()

foreach ($RelativePath in $ReplacementRelativePaths) {
  $Destination = Join-Path $CodexRoot $RelativePath
  if (Test-Path -LiteralPath $Destination) {
    if ($Force) {
      $BackupRelativePaths.Add($RelativePath)
    } else {
      $Conflicts.Add($Destination)
    }
  }
}

if ($Force -and -not $AgentsOnly) {
  $LegacySupportEntries = @(
    @{ RelativePath = "skills/.aivv"; Marker = "methodology.md" },
    @{ RelativePath = "skills/skills"; Marker = "aivv/SKILL.md" },
    @{ RelativePath = "skills/tools"; Marker = "dispatch.mjs" }
  )
  foreach ($Entry in $LegacySupportEntries) {
    $Destination = Join-Path $CodexRoot $Entry.RelativePath
    if ((Test-Path -LiteralPath $Destination) -and (Test-Path -LiteralPath (Join-Path $Destination $Entry.Marker))) {
      $BackupRelativePaths.Add($Entry.RelativePath)
    }
  }
}

$LegacyMethodology = Join-Path $SkillsDest "methodology"
if (-not $AgentsOnly -and $RemoveLegacyMethodology -and (Test-Path -LiteralPath $LegacyMethodology)) {
  $BackupRelativePaths.Add("skills/methodology")
}

if ($Conflicts.Count -gt 0) {
  $ConflictList = $Conflicts -join [Environment]::NewLine
  throw "Existing AIVV destinations found; no files were changed:`n$ConflictList`nRerun with -Force to back up and replace them."
}

# Windows PowerShell 5.1 does not read and write UTF-8 the way PowerShell 7 does, and Codex does not
# load a skill that starts with a byte-order mark. The [System.IO.File] calls below behave the same in both.
function Copy-CodexSkill {
  param(
    [string] $SourceName,
    [string] $DestName
  )

  $Dest = Join-Path $StagedSkills $DestName
  Copy-Item -Recurse -Force -LiteralPath (Join-Path $StagedRuntime "skills\$SourceName") -Destination $Dest
  # With these two files a skill finds aivv-runtime. It reads everything else there.
  New-Item -ItemType Directory -Path (Join-Path $Dest ".aivv") | Out-Null
  foreach ($File in "runtime-root.md", "runtime-root.mjs") {
    Copy-Item -LiteralPath (Join-Path $StagedRuntime ".aivv\$File") -Destination (Join-Path $Dest ".aivv\$File")
  }

  if ($SourceName -ne $DestName) {
    $SkillFile = Join-Path $Dest "SKILL.md"
    $Text = [System.IO.File]::ReadAllText($SkillFile)
    $Text = $Text -replace "(?m)^name:\s+methodology\s*$", "name: aivv-methodology"
    [System.IO.File]::WriteAllText($SkillFile, $Text)
  }
}

function New-CodexAgentToml {
  param(
    [string] $Name,
    [string] $Description,
    [string] $PromptPath,
    [string] $OutPath
  )

  $Prompt = [System.IO.File]::ReadAllText($PromptPath)

  if ($Prompt.Contains("'''")) {
    throw "Cannot embed triple-single-quote sequence in TOML developer_instructions: $PromptPath"
  }

  $Body = @"
Read the portable role definition below and follow it exactly. You are running under Codex, not Claude Code.

Codex-specific constraints:
- You are read-only: do not edit, create, delete, move, or overwrite files.
- Use shell commands only for inspection, search, and git reads; never run commands that modify workspace state.
- Do not spawn subagents.
- If web browsing is required by the host policy, use primary sources and cite them in your result.
- Return the structured output requested by the portable role.

Portable role definition:

$Prompt
"@

  # Codex before 0.149 applies sandbox_mode. Newer versions keep the sandbox of the session.
  $Toml = @"
name = "$Name"
description = "$Description"
sandbox_mode = "read-only"
developer_instructions = '''
$Body
'''

"@

  [System.IO.File]::WriteAllText($OutPath, $Toml)
}

function Remove-OldVerifiedBackups {
  param(
    [string] $Root,
    [int] $Keep,
    [string] $CurrentBackup
  )

  $CurrentFull = if ($CurrentBackup) { [System.IO.Path]::GetFullPath($CurrentBackup) } else { "" }
  $Candidates = @()
  foreach ($Entry in (Get-ChildItem -LiteralPath $Root -Directory -Force)) {
    if (-not ($Entry.Name.StartsWith(".aivv-install-backup.") -or $Entry.Name.StartsWith(".aivv-install-backup-"))) {
      continue
    }
    if ($Entry.Attributes -band [System.IO.FileAttributes]::ReparsePoint) {
      continue
    }
    $ReadmePath = Join-Path $Entry.FullName "README.txt"
    $PreviousPath = Join-Path $Entry.FullName "previous"
    if (-not (Test-Path -LiteralPath $ReadmePath -PathType Leaf)) {
      continue
    }
    if (-not (Test-Path -LiteralPath $PreviousPath -PathType Container)) {
      continue
    }
    $ReadmeItem = Get-Item -LiteralPath $ReadmePath -Force
    $PreviousItem = Get-Item -LiteralPath $PreviousPath -Force
    if (($ReadmeItem.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -or
        ($PreviousItem.Attributes -band [System.IO.FileAttributes]::ReparsePoint)) {
      continue
    }
    $FullPath = [System.IO.Path]::GetFullPath($Entry.FullName)
    $Candidates += [PSCustomObject]@{
      Name = $Entry.Name
      FullPath = $FullPath
      LastWriteTimeUtc = $Entry.LastWriteTimeUtc
      IsCurrent = [bool]($CurrentFull -and $FullPath -eq $CurrentFull)
    }
  }

  $Sorted = $Candidates | Sort-Object `
    @{ Expression = { $_.IsCurrent }; Descending = $true }, `
    @{ Expression = { $_.LastWriteTimeUtc }; Descending = $true }, `
    @{ Expression = { $_.Name }; Descending = $true }

  $Index = 0
  foreach ($Item in $Sorted) {
    $Index += 1
    if ($Index -gt $Keep) {
      Remove-Item -Recurse -Force -LiteralPath $Item.FullPath
    }
  }
}

# Assemble and validate the replacement before backing up or replacing live paths.
$CodexRoot = (New-Item -ItemType Directory -Force -Path $CodexRoot).FullName
$StageId = [Guid]::NewGuid().ToString('N')
$StagingRoot = Join-Path $CodexRoot ".aivv-install-stage-$StageId"
New-Item -ItemType Directory -Path $StagingRoot | Out-Null
$BackupRoot = $null
$SwapInProgress = $false
$PlacedRelativePaths = [System.Collections.Generic.List[string]]::new()
try {
  $StagedRuntime = Join-Path $StagingRoot "aivv-runtime"
  $StagedSkills = Join-Path $StagingRoot "skills"
  $StagedAgents = Join-Path $StagingRoot "agents"
  if ($AgentsOnly) {
    New-Item -ItemType Directory -Path $StagedRuntime, $StagedAgents | Out-Null
  } else {
    New-Item -ItemType Directory -Path $StagedRuntime, $StagedSkills, $StagedAgents | Out-Null
  }

  foreach ($RelativePath in @(".aivv", "skills", "tools")) {
    $Source = Join-Path $PluginSourceRoot $RelativePath
    Copy-Item -Recurse -Force -LiteralPath $Source -Destination (Join-Path $StagedRuntime $RelativePath)
  }
  Test-AivvRuntime $StagedRuntime

  if (-not $AgentsOnly) {
    Copy-CodexSkill -SourceName "aivv" -DestName "aivv"
    Copy-CodexSkill -SourceName "aivv-fix" -DestName "aivv-fix"
    Copy-CodexSkill -SourceName "aivv-calibrate" -DestName "aivv-calibrate"
    Copy-CodexSkill -SourceName "aivv-view" -DestName "aivv-view"
    Copy-CodexSkill -SourceName "methodology" -DestName "aivv-methodology"
  }

  New-CodexAgentToml `
    -Name "aivv-reviewer" `
    -Description "AIVV general advisory reviewer for session work, artifacts, plans, and decisions. Read-only." `
    -PromptPath (Join-Path $StagedRuntime ".aivv\prompts\reviewer-role.md") `
    -OutPath (Join-Path $StagedAgents "aivv-reviewer.toml")

  New-CodexAgentToml `
    -Name "aivv-investigator" `
    -Description "AIVV root-cause investigator for review findings. Read-only." `
    -PromptPath (Join-Path $StagedRuntime ".aivv\prompts\investigator-role.md") `
    -OutPath (Join-Path $StagedAgents "aivv-investigator.toml")

  if ($AgentsOnly) {
    New-Item -ItemType Directory -Force -Path $AgentsDest | Out-Null
  } else {
    New-Item -ItemType Directory -Force -Path $SkillsDest, $AgentsDest, $RuntimeDest | Out-Null
  }

  $SwapInProgress = $true
  if ($BackupRelativePaths.Count -gt 0) {
    # Keep this name short: in Windows PowerShell 5.1 a path has at most 260 characters.
    $BackupId = "$([DateTime]::UtcNow.ToString('yyyyMMddTHHmmssZ'))-$([Guid]::NewGuid().ToString('N').Substring(0, 6))"
    $BackupRoot = Join-Path $CodexRoot ".aivv-install-backup.$BackupId"
    New-Item -ItemType Directory -Path (Join-Path $BackupRoot "previous") | Out-Null
    [System.IO.File]::WriteAllLines((Join-Path $BackupRoot "README.txt"), [string[]] @(
      "Original Codex root: $CodexRoot",
      "Each entry under previous/ mirrors its original relative path under the Codex root.",
      "To restore an entry, copy it back to that same relative path."
    ))
    foreach ($RelativePath in $BackupRelativePaths) {
      $Previous = Join-Path $BackupRoot "previous/$RelativePath"
      New-Item -ItemType Directory -Force -Path (Split-Path -Parent $Previous) | Out-Null
      Move-Item -Force -LiteralPath (Join-Path $CodexRoot $RelativePath) -Destination $Previous
    }
  }
  foreach ($RelativePath in $ReplacementRelativePaths) {
    $Destination = Join-Path $CodexRoot $RelativePath
    if (Test-Path -LiteralPath $Destination) {
      throw "Destination exists: $Destination (rerun with -Force to replace)"
    }
    $PlacedRelativePaths.Add($RelativePath)
    Move-Item -Force -LiteralPath (Join-Path $StagingRoot $RelativePath) -Destination $Destination
  }
  $SwapInProgress = $false
  if ($BackupRoot) {
    Write-Host "Backed up existing AIVV destinations to $BackupRoot"
  }

  if ($KeepBackupsSet) {
    Remove-OldVerifiedBackups -Root $CodexRoot -Keep $KeepBackupsCount -CurrentBackup $BackupRoot
  }
} finally {
  # Ctrl+C skips catch blocks but not this one. An unfinished swap is undone: new files go back to
  # staging, old ones to their place.
  if ($SwapInProgress) {
    Write-Warning "The install did not finish. Putting everything back as it was."
    foreach ($RelativePath in $PlacedRelativePaths) {
      $Destination = Join-Path $CodexRoot $RelativePath
      if (Test-Path -LiteralPath $Destination) {
        Move-Item -Force -LiteralPath $Destination -Destination (Join-Path $StagingRoot $RelativePath) -ErrorAction Continue
      }
    }
    if ($BackupRoot) {
      $Restored = $true
      foreach ($RelativePath in $BackupRelativePaths) {
        $Destination = Join-Path $CodexRoot $RelativePath
        $Previous = Join-Path $BackupRoot "previous/$RelativePath"
        if (Test-Path -LiteralPath $Previous) {
          if (-not (Test-Path -LiteralPath $Destination)) {
            Move-Item -Force -LiteralPath $Previous -Destination $Destination -ErrorAction Continue
          }
          if (Test-Path -LiteralPath $Previous) {
            Write-Warning "Could not restore $Destination; compare it with $Previous"
            $Restored = $false
          }
        }
      }
      if ($Restored) {
        Remove-Item -Recurse -Force -LiteralPath $BackupRoot
      }
    }
  }
  if (Test-Path -LiteralPath $StagingRoot) {
    Remove-Item -Recurse -Force -LiteralPath $StagingRoot
  }
}

if ($AgentsOnly) {
  Write-Host "Installed AIVV Codex subagents into $AgentsDest"
  Write-Host "Restart Codex to pick up new subagents."
} else {
  Write-Host "Installed AIVV Codex skills into $SkillsDest"
  Write-Host "Installed AIVV Codex subagents into $AgentsDest"
  Write-Host "Installed AIVV Codex runtime support into $RuntimeDest/{.aivv,skills,tools}"
  Write-Host "Restart Codex to pick up new skills and subagents."
}
