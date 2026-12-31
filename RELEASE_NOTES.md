# CozyCat Read Aloud Userscript 0.6.0

- Improve PDF selection, tables, outlines, equations and literal punctuation in web text.
- Set a sleep timer in the isolated reader. Use the next heading when available, otherwise stop after the current segment. Optional leveling only attenuates loud online audio.
- Revoke consent or change credentials to drop pending work and stale audio. Previously transmitted requests cannot be recalled. The compatibility panel remains local-voice only. Existing script identity and permissions are unchanged.

改进 PDF 选区、表格、目录、公式及网页标点。独立面板支持定时停止、读完本章停止（无标题时按段停止）和可选在线音量均衡。撤销授权或更换凭据时取消后续请求并清除旧音频，已发送的请求无法撤回。兼容面板仍仅使用本机音色，脚本标识和权限不变。

## 0.5.1

The full-body orange cat now renders with opaque face and body layers. This prevents outlines from showing through on themes that dim icons. Removed the extra drop shadow for this style only. Playback, dragging, saved preferences and permissions are unchanged.

修正全身小橘猫的图层透明度，避免主题调暗图标时身体轮廓透过脸部。仅移除全身造型的额外投影，不改动头像、播放控制、拖动设置或权限。

## 0.5.0

Full-body orange cat, adjustable motion, drag and pause rest. Try the prose punctuation options in the local preview. Five more OpenRouter presets, public model and voice refresh, and optional strict filtering. Refresh is manual, without keys or reading text. [Provider retention](https://openrouter.ai/docs/guides/features/zdr) also depends on account settings.

全身小橘猫可调大小、动画及拖动；新增正文括号自然停顿、保留标点及跳过内容，可在设置中预览。OpenRouter 新增五款语音预设，支持手动刷新公开目录和可选严格筛选。刷新不发送密钥或正文。

The local compatibility panel remains system-only. No new userscript grants or website matches.

## 0.4.0

Choose a static or animated orange cat for the floating playback button. The compatibility panel can use it on its existing local playback control. The standard icon remains the default. Respects reduced motion. No additional permissions, external assets or online speech requests.

新增可选的静态和动态小橘猫悬浮播放按钮。默认保留标准图标，动态版遵循减少动态效果设置。兼容面板沿用本机语音，不新增权限和在线请求。

## 0.3.0

- Practice a sentence, play each 2, 3 or 5 times, or loop a panel selection. Repeats reuse prepared OpenRouter or MiMo audio. A missing cache ends the loop. Initial sentence splitting can increase calls.
- Preview PDF pages and selections locally, and choose up to three shortcuts inside the isolated reader.
- The compatibility panel supports local shadowing only. No new permissions, endpoints or persistent storage.

新增默认关闭的跟读模式、本机 PDF 本页与选区预览、三个可选悬浮快捷按钮。在线重播复用缓存，首次逐句准备可能增加请求次数。兼容面板仅使用本机语音。

## 0.2.4

- The isolated PDF reader now infers supported chapter hierarchies in unbookmarked text PDFs. Page navigation remains the fallback.
- Academic PDF reading skips complex equation blocks and preserves simple decorated variables, inclusive comparisons and standalone reference numbers, including in selected text.
- No new userscript permissions, network destinations or automatic voice requests.

## 0.2.3

- Compare function, interval and table wording in an offline text preview in both panels. The preview uses only fixed public examples and never calls a voice provider.
- Changing the isolated reader's scope invalidates the old navigation queue. Changing compatibility preferences reformats the already captured range and never rereads the entire page.
- Passage drags commit once; a drag from a replaced queue cannot jump the new one. The compatibility panel remains local-voice-only.

Install the updated script from Releases and refresh any already open page.

## 0.2.2

- Add a default-on "Repeat table headers for each row" control in both the isolated reader and local-voice compatibility panel. Turn it off to announce simple webpage table headers once, followed by row values.
- Keep smart/all/skip table policy independent. Preserve blank-cell positions and zero values; do not infer headers for nested/merged tables, partial selections or PDF text.
- Synchronize the portable core to 0.3.1 and pin the public web source snapshot. Existing CSP, credential isolation and explicit API consent protections remain unchanged.
- No private notes, documents, credentials or paid synthesis requests are used in the automated checks.

Import the new userscript from Releases and refresh the webpage. Existing settings and API workflows are not automatically changed.

## 0.2.1

Fix reading on websites whose security policies block the isolated reader, including GitHub.

- Switch to a local-voice compatibility panel if the isolated panel cannot start. Supports articles, selections, continuation, pause/resume, stop, jumps and speed.
- Keep API keys and PDF files out of the host webpage: compatibility mode has no credential input, remote voices or file import. Normal isolated-panel OpenRouter/MiMo and PDF workflows are unchanged.
- Keep site CSP and iframe sandbox protections intact; no new extension grants or privileged network bridge.
- Add restrictive-CSP and Trusted Types regression checks, including a real Tampermonkey check on the public GitHub repository.
- Sort bundled PDF resource names for matching Windows/Linux build output.

Verification: 19 unit tests, Edge webpage/PDF and API mock tests, restrictive-policy compatibility tests, and actual Tampermonkey 5.5.1 on ordinary and GitHub pages in isolated Chromium. No private text, keys or paid API calls were used. Live voice quality and mobile/background behavior remain unverified.

Update by importing `cozy-read-aloud.user.js` through Tampermonkey Utilities, then refresh the webpage. Restricted sites use local voices only. Use the release ZIP's `demo.html` for the full isolated interface, including optional API voices and imported PDFs.
