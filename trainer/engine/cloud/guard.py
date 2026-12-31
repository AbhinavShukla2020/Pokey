"""What a call on Modal can cost at most, worked out before anything starts, and what may be uploaded. Standard library only.

Modal bills the higher of what is asked for and what is used, so the worst case is every container at its hard limits
until its timeout, as often as it may start. Pre-empted and crashed containers start again outside `retries`
(modal.com/docs/guide/preemption and /retries), so `retries` alone bounds nothing: `begin` counts the starts of each job in a Volume.
"""
import dataclasses, getpass, json, os, pathlib, re, subprocess, sys

# Dollars, read at modal.com/pricing on 26 December 2026: functions that may be pre-empted, no region chosen. Read them again before a large run.
CORE_HOUR, GIB_HOUR = 0.0473, 0.0080
# Timeouts are kept to "a handful of seconds"; a container also stays for a moment after its work.
SLACK = 45


@dataclasses.dataclass
class Work:
    what: str
    calls: int
    cores: float  # the hard limit
    gib: float  # the hard limit
    seconds: int  # timeout and startup timeout together
    starts: int = 1

    def dollars(self):
        return self.calls * self.starts * (self.seconds + SLACK) / 3600 * (self.cores * CORE_HOUR + self.gib * GIB_HOUR)


def approve(works, most):
    """Prints the worst case and ends the program if it is above `most` dollars."""
    total = sum(w.dollars() for w in works)
    print("The most this can cost:")
    for w in works:
        print(f"  ${w.dollars():.3f}  {w.what}: {w.calls} x {w.cores:g} cores and {w.gib:g} GiB for at most {w.seconds + SLACK} s, started at most {w.starts} times")
    print(f"  ${total:.2f} in all; refused above ${most:.2f}", flush=True)
    if not total <= most:
        sys.exit("Too much. Nothing was started.")
    return total


def begin(folder, job, commit, starts):
    """Call this first in a container. False if the job was started often enough. `commit` is the Volume's."""
    f = pathlib.Path(folder) / "starts" / f"{job}.json"
    f.parent.mkdir(parents=True, exist_ok=True)
    n = json.loads(f.read_text())["starts"] if f.exists() else 0
    if n >= starts:
        return False
    f.write_text(json.dumps({"starts": n + 1}))
    commit()
    return True


def private(paths):
    """Places in these files or folders that name the person, this computer or a key. Nothing about them is written down here."""
    home = str(pathlib.Path.home())
    ask = lambda k: subprocess.run(["git", "config", k], capture_output=True, text=True).stdout.strip()
    words = {home, getpass.getuser(), os.uname().nodename.split(".")[0], ask("user.name"), *ask("user.name").split(), ask("user.email"), ask("user.email").split("@")[0], "/Us" + "ers/", "/private" + "/tmp"}
    words = [w.encode().lower() for w in words if len(w) > 3]
    keys = re.compile(rb"sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|a[ks]-[A-Za-z0-9]{20,}|xox[abp]-|-----BEGIN [A-Z ]*PRIVATE KEY|[\w.+-]+@[\w-]+\.(?:com|org|net|edu|io)\b")
    found = []
    for top in map(pathlib.Path, paths):
        for f in sorted(top.rglob("*")) if top.is_dir() else [top]:
            if f.is_file():
                b = f.read_bytes()
                low = b.lower()
                found += [f"{f}: names this person or computer" for w in words if w in low or w in str(f.relative_to(top)).lower().encode()]
                found += [f"{f}: looks like a key or an address: {m[0][:12]!r}.." for m in keys.finditer(b)]
    return found
