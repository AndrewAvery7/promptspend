"""The maintained flows, changed only where a rehearsal must differ.

The same text runs on both phones. After the first launch from an empty phone
the app is opened once more, as a person would. Apple's two questions are
answered when they appear. The iPhone reads a whole card as one label and adds
the example text to a field's name, so those labels are matched loosely.
Two flows need Android: the simulator has no airplane mode and no Tab key.
"""
import pathlib, re, sys
root, ios = pathlib.Path(sys.argv[1]), sys.argv[2] == 'ios'
ask = "- tapOn:\n    text: 'Ask App Not to Track'\n    optional: true\n"
again = ("- extendedWaitUntil:\n    visible: '.*(STEP 1 OF 3|Skip onboarding|What are you building|Ask App Not to Track).*'\n    timeout: 90000\n" + ask
         + "- stopApp\n- launchApp\n" + ask)
fresh = "- launchApp:\n    clearState: true\n"
def swap(text, old, new):
    assert old in text, old
    return text.replace(old, new)
for file in root.rglob('*.yaml'):
    if ios and file.name[0] in '67':
        file.unlink()
        continue
    text = file.read_text(encoding='utf8').replace(fresh, fresh + again)
    text = text.replace("'THE RECEIPTS BEHIND THE RATES'", "'.*THE RECEIPTS BEHIND THE RATES.*'")
    if file.name.startswith('2-'):
        text = text.replace("'System prompt text'", "'System prompt text.*'")
        tap = "- tapOn: 'System prompt text.*'\n"
        # The page can come to rest with the field below the screen.
        if 'centerElement' not in text:
            text = swap(text, tap, "- scrollUntilVisible:\n    element: 'System prompt text.*'\n    direction: DOWN\n    centerElement: true\n" + tap)
        # Maestro cannot close the iPhone's keyboard from a text field. The count
        # is found by scrolling with the keyboard open, on both phones.
        text = swap(text, "- hideKeyboard\n- scrollUntilVisible:\n    element: '12 tokens", "- scrollUntilVisible:\n    element: '12 tokens")
    if file.name.startswith('5-'):
        link = "- openLink: 'promptspend://estimate?m=claude-sonnet-5&t=9&sys=1234'\n"
        text = swap(text, link, link + "- tapOn:\n    text: 'Open'\n    optional: true\n")
    # A page can come to rest with the item behind the tab bar, where a tap lands
    # on the tab. Bring every item that is scrolled to into the middle.
    text = re.sub(r"(- scrollUntilVisible:\n(?:    .*\n)*?)(?=(?!    )|\Z)",
                  lambda m: m[1] if 'centerElement' in m[1] else m[1].replace('    direction: DOWN\n', '    direction: DOWN\n    centerElement: true\n'), text)
    file.write_text(text, encoding='utf8')
