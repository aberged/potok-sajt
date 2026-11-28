"""Writes src/views/icons.ts from Potok's copy of Heroicons, so the app draws
the same icons as the page (the site's editor and its buttons). Heroicons comes with potok-ide's dependencies:
run `mix deps.get` there first, with potok-ide next to this project, then
`python scripts/icons.py` here. Heroicons is MIT licensed by Tailwind Labs;
its notice goes into the file it writes and is in THIRD_PARTY_NOTICES.md."""

import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
HERO = HERE.parents[1] / "potok-ide" / "deps" / "heroicons" / "optimized" / "24"
OUT = HERE.parent / "src" / "views" / "icons.ts"

OUTLINE = {
    "menu": "bars-3",
    "close": "x-mark",
    "search": "magnifying-glass",
    "home": "home",
    "left": "chevron-left",
    "right": "chevron-right",
    "down": "chevron-down",
    "up": "chevron-up",
    "plus": "plus",
    "plusCircle": "plus-circle",
    "trash": "trash",
    "edit": "pencil-square",
    "eye": "eye",
    "eyeOff": "eye-slash",
    "settings": "cog-6-tooth",
    "palette": "swatch",
    "layout": "squares-2x2",
    "menuList": "queue-list",
    "page": "document-text",
    "article": "newspaper",
    "folder": "folder",
    "link": "link",
    "external": "arrow-top-right-on-square",
    "image": "photo",
    "gallery": "rectangle-stack",
    "video": "video-camera",
    "quote": "chat-bubble-bottom-center-text",
    "h2": "h2",
    "h3": "h3",
    "paragraph": "bars-3-bottom-left",
    "listBullet": "list-bullet",
    "listNumbered": "numbered-list",
    "table": "table-cells",
    "columns": "view-columns",
    "code": "code-bracket",
    "callout": "information-circle",
    "html": "code-bracket-square",
    "button": "cursor-arrow-rays",
    "separator": "minus",
    "cover": "film",
    "bold": "bold",
    "italic": "italic",
    "underline": "underline",
    "strike": "strikethrough",
    "share": "share",
    "comment": "chat-bubble-left-right",
    "calendar": "calendar-days",
    "clock": "clock",
    "globe": "globe-alt",
    "lock": "lock-closed",
    "users": "user-group",
    "check": "check",
    "checkCircle": "check-circle",
    "warning": "exclamation-triangle",
    "upload": "arrow-up-tray",
    "undo": "arrow-uturn-left",
    "redo": "arrow-uturn-right",
    "back": "arrow-left",
    "arrowUp": "arrow-up",
    "arrowDown": "arrow-down",
    "more": "ellipsis-horizontal",
    "sparkles": "sparkles",
    "publish": "rocket-launch",
    "move": "arrows-right-left",
    "desktop": "computer-desktop",
    "phone": "device-phone-mobile",
    "smile": "face-smile",
    "indent": "arrow-right",
    "outdent": "arrow-left-start-on-rectangle",
    "text": "language",
    "widgets": "squares-plus",
    "tiles": "squares-2x2",
    "hero": "sparkles",
    "mail": "envelope",
}

# Heroicons has no grip: drawn here in its outline style.
CUSTOM = {
    "drag": " ".join(
        f"M{x + 0.75} {y}a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0Z" for y in (6, 12, 18) for x in (9, 15)
    ),
}

SOLID = {"heart": "heart"}

# Kept by the bundler as a legal comment, so the build carries it too.
NOTICE = """/**
 * @license Heroicons, https://github.com/tailwindlabs/heroicons
 *
 * MIT License
 *
 * Copyright (c) Tailwind Labs, Inc.
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
"""


def paths(file: Path) -> list[str]:
    if not file.exists():
        sys.exit(f"{file} is missing: run `mix deps.get` in potok-ide first")
    found = re.findall(r'\sd="([^"]+)"', file.read_text(encoding="utf-8"))
    if not found:
        sys.exit(f"no path in {file}")
    return found


def main() -> None:
    lines = [f"  {name}: '{' '.join(paths(HERO / 'outline' / f'{hero}.svg'))}'," for name, hero in OUTLINE.items()]
    lines += [f"  {name}: '{d}'," for name, d in CUSTOM.items()]
    solid = [
        f"  {name}: [{', '.join(repr(d) for d in paths(HERO / 'solid' / f'{hero}.svg'))}],"
        for name, hero in SOLID.items()
    ]

    OUT.write_text(
        "// Icons from Heroicons, the set Potok's page draws with: the outline ones at\n"
        "// 24x24 with a 1.5 stroke, and a solid heart for a reaction. Written by\n"
        "// scripts/icons.py from potok-ide's deps/heroicons, plus a grip in the same\n"
        "// style, which Heroicons does not have.\n"
        "\n" + NOTICE + "\n"
        "import { html, svg, type TemplateResult } from 'lit-html';\n"
        "\n"
        "const PATHS = {\n" + "\n".join(lines) + "\n};\n"
        "\n"
        "const SOLID = {\n" + "\n".join(solid) + "\n};\n"
        "\n"
        "export type IconName = keyof typeof PATHS;\n"
        "export type SolidName = keyof typeof SOLID;\n"
        "\n"
        "export function icon(name: IconName, className = 'size-5'): TemplateResult {\n"
        "  return html`<svg\n"
        "    class=${className}\n"
        '    viewBox="0 0 24 24"\n'
        '    fill="none"\n'
        '    stroke="currentColor"\n'
        '    stroke-width="1.5"\n'
        '    stroke-linecap="round"\n'
        '    stroke-linejoin="round"\n'
        '    aria-hidden="true"\n'
        "  ><path d=${PATHS[name]}></path></svg>`;\n"
        "}\n"
        "\n"
        "/** A filled heart. */\n"
        "export function solidIcon(name: SolidName, className = 'size-5'): TemplateResult {\n"
        '  return html`<svg class=${className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">\n'
        "    ${SOLID[name].map((d) => svg`<path fill-rule=\"evenodd\" clip-rule=\"evenodd\" d=${d}></path>`)}\n"
        "  </svg>`;\n"
        "}\n",
        encoding="utf-8",
        newline="\n",
    )
    print(f"wrote {OUT.name}: {len(lines)} outline and {len(solid)} solid icons")


main()
