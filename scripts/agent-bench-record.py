#!/usr/bin/env python3
"""Record one terminal session for the agent-state bench (AG7, M843).

    python3 scripts/agent-bench-record.py <scenario.json> <out.rec.json>

Python, in a repository with no other Python, because the standard library's
`pty` gives a real pseudo-terminal on macOS and Linux with nothing to install.
The app's own PTY is node-pty, a native module built for Electron's ABI, which
plain node cannot load; and a recording made through anything that is not a
real PTY (a pipe) is a recording of a program that knows it has no terminal.

A scenario is what a person would do, with the truth written beside it:

    { "cli": "bash", "command": ["bash", "--rcfile", "{rc}", "-i"],
      "steps": [ { "wait": 1200 }, { "label": "idle" },
                 { "type": "echo hello\\r" }, ... ] }

`wait` sleeps (milliseconds) while output is collected, `type` writes
keystrokes, `label` states what the session is REALLY doing at that moment
(working, idle, needs-you), `hook` records an out-of-band event the app would
receive at that moment (Claude Code's Stop hook: "stop"). The recorder stamps
each with the time it happened. `{rc}` is replaced with the app's own bash
startup file when the scenario asks for one (see --rc).

The output is the bench's fixture: every chunk the PTY produced, as the string
node-pty would hand the app, with its time; every keystroke; every label.
Nothing is edited afterwards. A recording is evidence only while that is true.

The session runs with a bare environment and an empty HOME, so no user name,
host name or path of the machine that made it lands in the fixture.
"""
import codecs, json, os, pty, select, sys, tempfile, time


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--rc=')]
    rc = next((a[5:] for a in sys.argv[1:] if a.startswith('--rc=')), '')
    scenario = json.load(open(args[0]))
    home = tempfile.mkdtemp(prefix='bench-home-')
    # A fixed, plain prompt: the default one prints user@host and the cwd.
    open(os.path.join(home, '.bashrc'), 'w').write("PS1='$ '\n")
    command = [part.replace('{rc}', rc) for part in scenario['command']]
    env = {'HOME': home, 'PATH': '/usr/bin:/bin', 'TERM': 'xterm-256color', 'LANG': 'C.UTF-8'}
    pid, fd = pty.fork()
    if pid == 0:
        os.chdir(home)
        os.execvpe(command[0], command, env)
    decode = codecs.getincrementaldecoder('utf-8')('replace')
    started = time.monotonic()
    events = []
    now = lambda: int((time.monotonic() - started) * 1000)
    alive = True

    def collect(ms):
        nonlocal alive
        until = time.monotonic() + ms / 1000
        while alive:
            left = until - time.monotonic()
            if left <= 0:
                return
            ready, _, _ = select.select([fd], [], [], left)
            if not ready:
                return
            try:
                data = os.read(fd, 65536)
            except OSError:
                data = b''
            if not data:
                alive = False
                events.append({'at': now(), 'exit': True})
                return
            text = decode.decode(data)
            if text:
                events.append({'at': now(), 'out': text})

    for step in scenario['steps']:
        if 'wait' in step:
            collect(step['wait'])
        elif 'type' in step:
            events.append({'at': now(), 'input': step['type']})
            os.write(fd, step['type'].encode())
        elif 'hook' in step:
            events.append({'at': now(), 'hook': step['hook']})
        elif 'label' in step:
            event = {'at': now(), 'label': step['label']}
            if 'known' in step:
                event['known'] = step['known']
            events.append(event)
    collect(500)
    out = {
        'cli': scenario['cli'],
        'source': 'recorded',
        'how': 'scripts/agent-bench-record.py, a real PTY; nothing edited after capture',
        'what': scenario.get('what', ''),
        'command': scenario['command'],
        'events': events,
    }
    json.dump(out, open(args[1], 'w'), indent=1, ensure_ascii=True)
    print('%s: %d events over %d ms' % (args[1], len(events), now()))


main()
