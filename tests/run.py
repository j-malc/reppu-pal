"""Runs the automated checks in a real browser.

    python3 tests/run.py                 all of them
    python3 tests/run.py data drag       only these
    python3 tests/run.py --list          what there is

Exits with 1 if anything failed. Pictures go to tests/shots/, which git ignores.
"""
import importlib
import sys
import time
import traceback

from playwright.sync_api import sync_playwright

from browser import Run, launch, serve

# Quickest first. Each is a file here, check_<name>.py, with a run(t) function.
CHECKS = ['data', 'loadouts', 'flow', 'saves', 'drag', 'loop', 'touch', 'zoom', 'sizes', 'share', 'failures', 'access', 'memory', 'geometry']


def main(args):
    if '--list' in args:
        for name in CHECKS:
            print(f'{name:10} {importlib.import_module("check_" + name).__doc__.splitlines()[0]}')
        return 0
    unknown = [a for a in args if a not in CHECKS]
    if unknown:
        print(f'No check called {", ".join(unknown)}. There are: {", ".join(CHECKS)}')
        return 2

    failed = 0
    with serve() as url, sync_playwright() as p:
        browser = launch(p)
        for name in args or CHECKS:
            t = Run(browser, url, name)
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
    print(f'\n{failed} failed' if failed else '\nAll passed')
    return 1 if failed else 0


if __name__ == '__main__':
    # A Windows console may not be able to print every character in a message.
    sys.stdout.reconfigure(errors='replace')
    sys.exit(main(sys.argv[1:]))
