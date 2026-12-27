import { theme } from "antd";

// Adapted from DataV-React Decoration5 (DataV-Team, MIT). Keep the license in compiled host assets.
const notice = `The MIT License (MIT)

Copyright (c) 2019-present, DataV-Team

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.`;
const circuit = "0,2 180,2 200,4 250,4 270,6 720,6 750,4 800,4 820,2 1000,2";

export function ThemeRail() {
  const { token } = theme.useToken();
  if (!("managerSkin" in token) || token.managerSkin !== "navy-tech") return null;
  return <svg className="theme-rail" viewBox="0 0 1000 10" preserveAspectRatio="none" fill="none"
    aria-hidden="true" focusable="false" stroke="currentColor">
    <metadata>{notice}</metadata>
    <polyline vectorEffect="non-scaling-stroke" opacity=".44" points={circuit} />
    <polyline className="theme-rail-signal" pathLength="100" points={circuit} strokeWidth="3.5"
      opacity=".22" strokeDasharray="9 91" />
    <polyline className="theme-rail-signal" pathLength="100" points={circuit} strokeWidth="1.5"
      strokeDasharray=".45 .45 4 95.1" />
    <polyline className="theme-rail-signal theme-rail-return" pathLength="100" points={circuit} strokeWidth="1.5"
      strokeDasharray=".6 1 2 96.4" />
    <path d="M25 5h89m772 0h89" strokeDasharray="1 4" opacity=".55" />
    <path d="M438 3h30l5 3h54l5-3h30" opacity=".55" fill="none" />
    <path d="M493 6l7-4 7 4-7 3z" fill="currentColor" />
    <path d="M300 8H700" vectorEffect="non-scaling-stroke" opacity=".7" />
    <path d="M202 7h44M754 7h44" strokeWidth="2" strokeDasharray="5 3" />
    <path d="M267 6l3-2 3 2-3 2zM717 6l3-2 3 2-3 2z" fill="currentColor" />
  </svg>;
}
