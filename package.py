"""Assemble the hackathon submission folder: dist/Project and dist/Sunshift_Project.zip.

The jury sees only README.txt, the launchers and Sunshift.exe in Project/; everything else
goes into Project/source/, where the launchers look for app.py.

Run after build-windows.ps1 so that dist/Sunshift.exe is included. Only files tracked by
git are copied, so local databases, credentials and test output never reach the archive.
Add Project_Summary.pdf and the presentation next to Project/ before uploading the ZIP.
"""
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DIST = ROOT / "dist"
TARGET = DIST / "Project"
ARCHIVE = DIST / "Sunshift_Project.zip"
SKIP = (".github/", ".editorconfig", ".gitattributes", ".gitignore")
EXECUTABLE = (".sh", ".command")
WINDOWS_TEXT = (".cmd", ".txt")
TOP = ("README.txt", "START_HERE_Windows.cmd", "START_HERE_macOS.command", "START_HERE_Linux.sh",
       "Sunshift.exe")


def tracked():
    names = subprocess.run(["git", "ls-files", "-z"], cwd=ROOT, check=True,
                           capture_output=True).stdout.decode().split("\0")
    return [n for n in names if n and not n.startswith(SKIP) and (ROOT / n).is_file()]


def main():
    exe = DIST / "Sunshift.exe"
    if not exe.exists():
        sys.exit("dist/Sunshift.exe is missing. Run .\\build-windows.ps1 first.")
    shutil.rmtree(TARGET, ignore_errors=True)
    files = tracked()
    with zipfile.ZipFile(ARCHIVE, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for name in files + ["Sunshift.exe"]:
            source = exe if name == "Sunshift.exe" else ROOT / name
            data = source.read_bytes()
            if name.endswith(WINDOWS_TEXT):
                data = data.replace(b"\r\n", b"\n").replace(b"\n", b"\r\n")
            name = name if name in TOP else "source/" + name
            out = TARGET / name
            out.parent.mkdir(parents=True, exist_ok=True)
            out.write_bytes(data)
            info = zipfile.ZipInfo("Project/" + name, date_time=(2026, 12, 18, 12, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = (0o755 if name.endswith(EXECUTABLE) else 0o644) << 16
            archive.writestr(info, data)
    print(f"{len(files) + 1} files -> {TARGET.relative_to(ROOT)} and {ARCHIVE.relative_to(ROOT)}"
          f" ({ARCHIVE.stat().st_size / 1e6:.1f} MB)")


if __name__ == "__main__":
    main()
