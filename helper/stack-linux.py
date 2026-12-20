#!/usr/bin/python3
"""Prints the ordinary windows on screen, front to back, each time they change:
one JSON line of [id, pid, x, y, width, height]. Reads no titles or contents.
The desktop comes separately. Stops when Nextup closes its end of the pipe.

A line of ids from Nextup brings those windows to the front, one after the other."""
import ctypes as c
import json
import os
import select
import sys
import time

X = c.CDLL('libX11.so.6')
P, UL, I, U = c.c_void_p, c.c_ulong, c.c_int, c.c_uint
X.XOpenDisplay.restype = P
X.XDefaultRootWindow.argtypes = [P]
X.XDefaultRootWindow.restype = UL
X.XInternAtom.argtypes = [P, c.c_char_p, I]
X.XInternAtom.restype = UL
X.XGetWindowProperty.argtypes = [P, UL, UL, c.c_long, c.c_long, I, UL, c.POINTER(UL), c.POINTER(I), c.POINTER(UL), c.POINTER(UL), c.POINTER(P)]
X.XGetGeometry.argtypes = [P, UL, c.POINTER(UL), c.POINTER(I), c.POINTER(I), c.POINTER(U), c.POINTER(U), c.POINTER(U), c.POINTER(U)]
X.XTranslateCoordinates.argtypes = [P, UL, UL, I, I, c.POINTER(I), c.POINTER(I), c.POINTER(UL)]
X.XFree.argtypes = [P]


class ClientMessage(c.Structure):
    _fields_ = [('type', I), ('serial', UL), ('send_event', I), ('display', P), ('window', UL),
                ('message_type', UL), ('format', I), ('data', c.c_long * 5), ('rest', c.c_long * 24)]


X.XSendEvent.argtypes = [P, UL, I, c.c_long, c.POINTER(ClientMessage)]
X.XFlush.argtypes = [P]

# A window can disappear while it is being asked about; that must not end the program.
HANDLER = c.CFUNCTYPE(I, P, P)
ignore = HANDLER(lambda d, e: 0)
X.XSetErrorHandler.argtypes = [HANDLER]
X.XSetErrorHandler(ignore)

d = X.XOpenDisplay(None)
if not d:
    sys.exit('No X display')
root = X.XDefaultRootWindow(d)
atoms = {}


def atom(name):
    if name not in atoms:
        atoms[name] = X.XInternAtom(d, name.encode(), 0)
    return atoms[name]


def prop(w, name):
    kind, fmt, n, rest, data = UL(), I(), UL(), UL(), P()
    if X.XGetWindowProperty(d, w, atom(name), 0, 4096, 0, 0, c.byref(kind), c.byref(fmt), c.byref(n), c.byref(rest), c.byref(data)) or not data:
        return []
    out = list(c.cast(data, c.POINTER(UL))[:n.value]) if fmt.value == 32 else []
    X.XFree(data)
    return out


def rect(w):
    r, x, y, wd, h, bw, dp, child = UL(), I(), I(), U(), U(), U(), U(), UL()
    if not X.XGetGeometry(d, w, c.byref(r), c.byref(x), c.byref(y), c.byref(wd), c.byref(h), c.byref(bw), c.byref(dp)):
        return None
    if not X.XTranslateCoordinates(d, w, root, 0, 0, c.byref(x), c.byref(y), c.byref(child)):
        return None
    return [x.value, y.value, wd.value, h.value]


def stack():
    rows, desktop = [], None
    here = prop(root, '_NET_CURRENT_DESKTOP')
    for w in reversed(prop(root, '_NET_CLIENT_LIST_STACKING')):
        r = rect(w)
        if r is None:
            continue
        row = [w, (prop(w, '_NET_WM_PID') or [0])[0]] + r
        kinds = prop(w, '_NET_WM_WINDOW_TYPE')
        if atom('_NET_WM_WINDOW_TYPE_DESKTOP') in kinds:
            desktop = desktop or row
            continue
        states = prop(w, '_NET_WM_STATE')
        space = prop(w, '_NET_WM_DESKTOP')
        if (atom('_NET_WM_WINDOW_TYPE_DOCK') in kinds or atom('_NET_WM_STATE_HIDDEN') in states
                or atom('_NET_WM_STATE_ABOVE') in states or r[2] < 50 or r[3] < 50
                or (space and here and space[0] not in (here[0], 0xFFFFFFFF))):
            continue
        rows.append(row)
    return json.dumps({'windows': rows, 'desktop': desktop})


def to_front(ids):
    # The first is the dark layer, which may only just have been shown.
    for _ in range(20):
        if ids[0] in prop(root, '_NET_CLIENT_LIST_STACKING'):
            break
        time.sleep(0.025)
    for w in ids:
        # 33 is a client message; 2 asks as a window tool would, 0 means "above".
        e = ClientMessage(type=33, window=w, message_type=atom('_NET_RESTACK_WINDOW'), format=32, data=(2, 0, 0, 0, 0))
        X.XSendEvent(d, root, 0, (1 << 19) | (1 << 20), c.byref(e))
    X.XFlush(d)


last, text = '', b''
while True:
    line = stack()
    if line != last:
        print(line, flush=True)
        last = line
    if select.select([0], [], [], 0.1)[0]:
        got = os.read(0, 4096)
        if not got:
            break
        *lines, text = (text + got).split(b'\n')
        for one in lines:
            if one:
                to_front([int(i) for i in one.split()])
