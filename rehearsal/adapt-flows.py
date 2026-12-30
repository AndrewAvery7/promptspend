"""The maintained flows, changed only where a rehearsal must differ.

After the first launch from an empty phone the app is opened once more, as a
person would. Apple's tracking question is answered. The iPhone reads a whole
card as one label, and its simulator has no airplane mode or Tab key.
"""
import pathlib, sys
root, ios = pathlib.Path(sys.argv[1]), sys.argv[2] == 'ios'
ask = "- tapOn:\n    text: 'Ask App Not to Track'\n    optional: true\n" if ios else ''
again = ("- extendedWaitUntil:\n    visible: '.*(STEP 1 OF 3|Skip onboarding|Ask App Not to Track).*'\n    timeout: 90000\n" + ask
         + "- stopApp\n- launchApp\n" + ask)
fresh = "- launchApp:\n    clearState: true\n"
for file in root.rglob('*.yaml'):
    text = file.read_text(encoding='utf8').replace(fresh, fresh + again)
    if ios:
        text = text.replace("'THE RECEIPTS BEHIND THE RATES'", "'.*THE RECEIPTS BEHIND THE RATES.*'")
        # Less fits on its screen, and iOS asks before it hands a link to an app.
        field = "- tapOn: 'System prompt text'\n"
        text = text.replace(field, "- scrollUntilVisible:\n    element: 'System prompt text'\n    direction: DOWN\n    centerElement: true\n" + field)
        # The iPhone adds the placeholder to a field's name.
        text = text.replace("'System prompt text'", "'System prompt text.*'")
        # Maestro cannot close the iPhone's keyboard from a text field; the
        # count sits above the field, so it is in sight anyway.
        text = text.replace("- hideKeyboard\n- scrollUntilVisible:\n    element: '12 tokens", "- extendedWaitUntil:\n    visible: '12 tokens")
        text = text.replace("GPT-5\\.4'\n    direction: DOWN\n    timeout", "GPT-5\\.4'\n    timeout")
        link = "- openLink: 'promptspend://estimate?m=claude-sonnet-5&t=9&sys=1234'\n"
        text = text.replace(link, link + "- tapOn:\n    text: 'Open'\n    optional: true\n")
        if file.name[0] in '67':
            file.unlink()
            continue
    file.write_text(text, encoding='utf8')
