"""Run a program that may not call shutdown(2), as in Codex's sandbox on Linux.

Node ends the piped input of a synchronous child with that call. Where it is refused, a child that
reads its input to the end waits forever.
"""
import ctypes, os, platform, struct, sys

ARCH, SHUTDOWN = {"x86_64": (0xC000003E, 48), "aarch64": (0xC00000B7, 210)}[platform.machine()]
ALLOW, EPERM = 0x7FFF0000, 0x00050001
filters = b"".join(struct.pack("HBBI", *step) for step in (
    (0x20, 0, 0, 4),  # the architecture
    (0x15, 0, 3, ARCH),
    (0x20, 0, 0, 0),  # the number of the call
    (0x15, 0, 1, SHUTDOWN),
    (0x06, 0, 0, EPERM),
    (0x06, 0, 0, ALLOW),
))
buffer = ctypes.create_string_buffer(filters)


class Program(ctypes.Structure):
    _fields_ = [("length", ctypes.c_ushort), ("filters", ctypes.c_void_p)]


libc = ctypes.CDLL(None, use_errno=True)
program = Program(len(filters) // 8, ctypes.addressof(buffer))
if libc.prctl(38, 1, 0, 0, 0) or libc.prctl(22, 2, ctypes.byref(program), 0, 0):
    raise OSError(ctypes.get_errno(), "cannot install the filter")
os.execvp(sys.argv[1], sys.argv[1:])
