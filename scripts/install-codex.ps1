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

if (-not (Test-Path (Join-Path $PluginSourceRoot "skills")) -or -not (Test-Path (Join-Path $PluginSourceRoot ".aivv"))) {
  throw "AIVV plugin source root is incomplete: $PluginSourceRoot"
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

if ($Scope -eq "user" -and $env:CODEX_HOME) {
  $CodexRoot = $env:CODEX_HOME
} elseif ($Scope -eq "user") {
  $CodexRoot = Join-Path $HOME ".codex"
} else {
  $CodexRoot = Join-Path $RepoRoot ".codex"
}
if ($env:AIVV_CODEX_ROOT_OVERRIDE) {
  $CodexRoot = $env:AIVV_CODEX_ROOT_OVERRIDE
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

function Copy-CodexSkill {
  param(
    [string] $SourceName,
    [string] $DestName,
    [string] $Description,
    [string[]] $ToolDependencies,
    [switch] $RenameFrontmatter
  )

  $Source = Join-Path $StagedRuntime "skills\$SourceName"
  $Dest = Join-Path $StagedSkills $DestName

  Copy-Item -Recurse -Force -LiteralPath $Source -Destination $Dest
  Copy-Item -Recurse -Force -LiteralPath (Join-Path $StagedRuntime ".aivv") -Destination (Join-Path $Dest ".aivv")

  if (-not (Test-Path -LiteralPath (Join-Path $Dest "SKILL.md") -PathType Leaf) -or
      -not (Test-Path -LiteralPath (Join-Path $Dest ".aivv/runtime-root.mjs") -PathType Leaf)) {
    throw "Incomplete staged Codex skill: $Dest"
  }

  if ($RenameFrontmatter) {
    $SkillFile = Join-Path $Dest "SKILL.md"
    $Text = Get-Content -LiteralPath $SkillFile -Raw
    $Text = $Text -replace "(?m)^name:\s+methodology\s*$", "name: aivv-methodology"
    Set-Content -LiteralPath $SkillFile -Value $Text -Encoding utf8
  }

  $MetaDir = Join-Path $Dest "agents"
  New-Item -ItemType Directory -Force -Path $MetaDir | Out-Null

  $Yaml = @(
    "name: $DestName",
    "description: $Description",
    "invocation_policy: explicit",
    "tool_dependencies:"
  ) + ($ToolDependencies | ForEach-Object { "  - $_" })

  Set-Content -LiteralPath (Join-Path $MetaDir "openai.yaml") -Value $Yaml -Encoding utf8
}

function Remove-LegacySupportDirectory {
  param(
    [string] $Path,
    [string] $Marker
  )

  if (-not (Test-Path $Path)) {
    return
  }

  $MarkerPath = Join-Path $Path $Marker
  if (Test-Path $MarkerPath) {
    Remove-Item -Recurse -Force -LiteralPath $Path
  } else {
    Write-Warning "Skipping non-AIVV-looking legacy support path: $Path"
  }
}

function New-CodexAgentToml {
  param(
    [string] $Name,
    [string] $Description,
    [string] $PromptPath,
    [string] $OutPath
  )

  $Prompt = Get-Content -LiteralPath $PromptPath -Raw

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

  $Toml = @"
name = "$Name"
description = "$Description"
sandbox_mode = "read-only"
developer_instructions = '''
$Body
'''
"@

  Set-Content -LiteralPath $OutPath -Value $Toml -Encoding utf8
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
New-Item -ItemType Directory -Force -Path $CodexRoot | Out-Null
$StageId = [Guid]::NewGuid().ToString('N')
$StagingRoot = Join-Path $CodexRoot ".aivv-install-stage-$StageId"
New-Item -ItemType Directory -Path $StagingRoot | Out-Null
$BackupRoot = $null
$SwapInProgress = $false
$ReplacedRelativePaths = [System.Collections.Generic.List[string]]::new()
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
    Copy-CodexSkill `
      -SourceName "aivv" `
      -DestName "aivv" `
      -Description "AIVV IV&V review orchestration skill" `
      -ToolDependencies @("apply_patch", "shell_command", "spawn_agent")

    Copy-CodexSkill `
      -SourceName "aivv-fix" `
      -DestName "aivv-fix" `
      -Description "AIVV finding investigation and remediation skill" `
      -ToolDependencies @("apply_patch", "shell_command", "spawn_agent")

    Copy-CodexSkill `
      -SourceName "aivv-calibrate" `
      -DestName "aivv-calibrate" `
      -Description "AIVV calibration corpus visualization skill (read-only)" `
      -ToolDependencies @("shell_command")

    Copy-CodexSkill `
      -SourceName "aivv-view" `
      -DestName "aivv-view" `
      -Description "AIVV read-only findings viewer skill" `
      -ToolDependencies @("shell_command")

    Copy-CodexSkill `
      -SourceName "methodology" `
      -DestName "aivv-methodology" `
      -Description "AIVV methodology support skill" `
      -ToolDependencies @("shell_command") `
      -RenameFrontmatter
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

  if ($BackupRelativePaths.Count -gt 0) {
    $BackupId = "$([DateTime]::UtcNow.ToString('yyyyMMddTHHmmss'))-$PID-$([Guid]::NewGuid().ToString('N'))"
    $BackupRoot = Join-Path $CodexRoot ".aivv-install-backup-$BackupId"
    New-Item -ItemType Directory -Path $BackupRoot | Out-Null

    foreach ($RelativePath in $BackupRelativePaths) {
      $Source = Join-Path $CodexRoot $RelativePath
      $BackupDestination = Join-Path (Join-Path $BackupRoot "previous") $RelativePath
      New-Item -ItemType Directory -Force -Path (Split-Path -Parent $BackupDestination) | Out-Null
      Copy-Item -Recurse -Force -LiteralPath $Source -Destination $BackupDestination
    }

    @(
      "Original Codex root: $CodexRoot",
      "Each entry under previous/ mirrors its original relative path under the Codex root.",
      "To restore an entry, copy it back to that same relative path."
    ) | Set-Content -LiteralPath (Join-Path $BackupRoot "README.txt") -Encoding utf8
    Write-Host "Backed up existing AIVV destinations to $BackupRoot"
  }

  if ($AgentsOnly) {
    New-Item -ItemType Directory -Force -Path $AgentsDest | Out-Null
  } else {
    New-Item -ItemType Directory -Force -Path $SkillsDest, $AgentsDest, $RuntimeDest | Out-Null
  }

  $SwapInProgress = $true
  foreach ($RelativePath in $ReplacementRelativePaths) {
    $Destination = Join-Path $CodexRoot $RelativePath
    if (Test-Path -LiteralPath $Destination) {
      if (-not $Force) {
        throw "Destination exists: $Destination (rerun with -Force to replace)"
      }
      $ReplacedRelativePaths.Add($RelativePath)
      Remove-Item -Recurse -Force -LiteralPath $Destination
    } else {
      $ReplacedRelativePaths.Add($RelativePath)
    }
    Move-Item -Force -LiteralPath (Join-Path $StagingRoot $RelativePath) -Destination $Destination
  }
  $SwapInProgress = $false

  if (-not $AgentsOnly) {
    if ($Force) {
      Remove-LegacySupportDirectory -Path (Join-Path $SkillsDest ".aivv") -Marker "methodology.md"
      Remove-LegacySupportDirectory -Path (Join-Path $SkillsDest "skills") -Marker "aivv/SKILL.md"
      Remove-LegacySupportDirectory -Path (Join-Path $SkillsDest "tools") -Marker "dispatch.mjs"
    }

    if ($RemoveLegacyMethodology -and (Test-Path -LiteralPath $LegacyMethodology)) {
      Remove-Item -Recurse -Force -LiteralPath $LegacyMethodology
    }
  }

  if ($KeepBackupsSet) {
    Remove-OldVerifiedBackups -Root $CodexRoot -Keep $KeepBackupsCount -CurrentBackup $BackupRoot
  }
} catch {
  if ($SwapInProgress -and $ReplacedRelativePaths.Count -gt 0) {
    Write-Warning "Install failed during replacement; attempting rollback"
    foreach ($RelativePath in $ReplacedRelativePaths) {
      $Destination = Join-Path $CodexRoot $RelativePath
      $BackupSource = if ($BackupRoot) { Join-Path (Join-Path $BackupRoot "previous") $RelativePath } else { $null }
      try {
        if ($BackupSource -and (Test-Path -LiteralPath $BackupSource)) {
          if (Test-Path -LiteralPath $Destination) {
            Remove-Item -Recurse -Force -LiteralPath $Destination
          }
          New-Item -ItemType Directory -Force -Path (Split-Path -Parent $Destination) | Out-Null
          Copy-Item -Recurse -Force -LiteralPath $BackupSource -Destination $Destination
        } elseif (Test-Path -LiteralPath $Destination) {
          Remove-Item -Recurse -Force -LiteralPath $Destination
        }
      } catch {
        Write-Warning "Failed to restore $Destination"
      }
    }
  }
  throw
} finally {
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
