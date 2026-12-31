"""Runs the automated checks in a real browser.

    python3 tests/run.py                 all of them
    python3 tests/run.py data drag       only these
    python3 tests/run.py --jobs 1        one at a time
    python3 tests/run.py --list          what there is

Several run side by side, each with a browser of its own. Exits with 1 if anything failed. Pictures go to tests/shots/, which git ignores.
"""
import importlib
import os
import subprocess
import sys
import time
import traceback
from concurrent.futures import ThreadPoolExecutor, as_completed

from playwright.sync_api import sync_playwright

from browser import Run, launch, serve

# Quickest first. Each is a file here, check_<name>.py, with a run(t) function.
CHECKS = ['data', 'loadouts', 'flow', 'saves', 'drag', 'loop', 'touch', 'zoom', 'sizes', 'share', 'failures', 'access', 'memory', 'geometry']
# These take the longest, slowest first.
SLOW = ['geometry', 'memory', 'loop', 'share', 'saves', 'drag']


def side_by_side(names, jobs):
    """Runs each check in a process of its own and prints what it says once it is done."""
    def one(name):
        return subprocess.run([sys.executable, __file__, '--jobs', '1', '--quiet', name], capture_output=True, text=True, encoding='utf-8', errors='replace', env={**os.environ, 'PYTHONIOENCODING': 'utf-8'})

    failed = []
    with ThreadPoolExecutor(jobs) as pool:
        # The slowest start first, so none is left to run alone at the end.
        runs = {pool.submit(one, name): name for name in sorted(names, key=lambda n: SLOW.index(n) if n in SLOW else len(SLOW))}
        for done in as_completed(runs):
            r = done.result()
            print(r.stdout.rstrip() or f'FAIL {runs[done]}\n{r.stderr}', flush=True)
            if r.returncode:
                failed.append(runs[done])
    print(f'\nFailed: {", ".join(failed)}' if failed else '\nAll passed')
    return 1 if failed else 0


def main(args):
    jobs, quiet = os.cpu_count() or 1, '--quiet' in args
    if '--jobs' in args:
        at = args.index('--jobs')
        jobs = int(args[at + 1])
        args = args[:at] + args[at + 2:]
    args = [a for a in args if a != '--quiet']
    if '--list' in args:
        for name in CHECKS:
            print(f'{name:10} {importlib.import_module("check_" + name).__doc__.splitlines()[0]}')
        return 0
    unknown = [a for a in args if a not in CHECKS]
    if unknown:
        print(f'No check called {", ".join(unknown)}. There are: {", ".join(CHECKS)}')
        return 2

    names = args or CHECKS
    if jobs > 1 and len(names) > 1:
        return side_by_side(names, jobs)

    failed = 0
    with serve() as url, sync_playwright() as p:
        browser = launch(p)
        for name in names:
            t = Run(browser, url, name)
            if not quiet:
                print(f'     {name}', end='\r', flush=True)
            start = time.monotonic()
            try:
                importlib.import_module('check_' + name).run(t)
            except Exception:
                t.ok('ran to the end', False, traceback.format_exc())
            t.close()
            failed += len(t.failures)
            print(f'{"FAIL" if t.failures else "ok":4} {name:10} {t.count:4} checks  {time.monotonic() - start:5.1f} s', flush=True)
            for f in t.failures:
                print('     - ' + f.replace('\n', '\n       '), flush=True)
        browser.close()
    if not quiet:
        print(f'\n{failed} failed' if failed else '\nAll passed')
    return 1 if failed else 0


if __name__ == '__main__':
    # A Windows console may not be able to print every character in a message.
    sys.stdout.reconfigure(errors='replace')
    sys.exit(main(sys.argv[1:]))
