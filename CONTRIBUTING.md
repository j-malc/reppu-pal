# Contributing

Corrections from people who own the gear are the most useful thing you can send.

## Correct a measurement

Measure it, and either [open a "Wrong measurement" issue](../../issues/new/choose) or change the number in `src/gear.js` and send a pull request. Say how you measured it, with a photo if you can. If the number was on the item's `est` list, take it off.

Don't add photos, logos or artwork from Savotta or a shop to the repo.

## Report a bug

[Open a "Bug" issue](../../issues/new/choose) with what happened and your device and browser.

## Change the code

- Keep the style that is there: plain JavaScript modules, two spaces, single quotes, semicolons, a short comment where the reason isn't obvious. There is no build step and nothing to install; please keep it that way.
- The screen is kept bare on purpose. Before adding a button or a panel, ask in an issue.
- Run `python3 tests/run.py` before sending it, and say what you looked at. [How to set up the tests](README.md#testing-it).
- One subject per pull request, with a before and after picture if it changes how something looks.
- If it changes a color or a shape, take the link preview and the README picture again with `python3 tests/pictures.py`.

By sending a change you agree to license it under the [MIT license](LICENSE).
