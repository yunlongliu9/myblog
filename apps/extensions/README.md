# 学习收藏夹 · Study Shelf

一个可独立运行的私人收藏服务，同时提供可选的 Chrome / Edge 插件。手机上直接用网页。MyBlog 的入口在 **服务 → 学习收藏夹**，路径为 `/services/extensions/`。

## 使用

1. 点「收藏资源」，粘贴一条链接、带链接的分享文案，或上传一个文件。可以填写名称。相同的 URL 会打开已有记录。
2. 左列打开原链接或下载保存的原文件。右列打开已经缓存的解读。等待中的资源可以先关闭，后台会继续处理。
3. 视频可浏览完整字幕、搜索句子、切换可用字幕语言。YouTube 和 B 站的时间戳可以跳回视频。文章和文件显示重点摘录及提取正文。重点摘录来自原文，不能替代核实。
4. 登录限制、无字幕或公开内容不完整时，在原记录中补充正文、截图、SRT / VTT 或有权处理的音视频。补充内容会替换上一次的补充材料。提取失败时仍能访问上次成功的结果。
5. 点「ChatGPT」会把提问和内容复制到剪贴板，并打开网页版，需自行粘贴发送。手机在阅读页中操作。若文件无法提取，下载后可以手动添加到 ChatGPT。没有 API 费用，也不会自动上传到 ChatGPT。
6. 用「…」重命名、标记已学完、移回待学习或删除。删除会从数据库移除该记录，并移除对应文件。

## 各类资源怎样处理

| 来源 | 处理方式 | 限制 |
| --- | --- | --- |
| YouTube、Shorts、直播回放 | [youtube-transcript-api](https://github.com/jdepoix/youtube-transcript-api) 取单个视频的一条完整字幕轨，包含时间戳。优先简体中文，之后其他中文、英语、德语和其他语言 | 可取人工字幕和自动字幕。平台限制、无字幕和部分地区会失败 |
| B 站、b23.tv | 视频信息、分 P、播放器 CC 字幕接口。插件还能尝试浏览器会话中可读的字幕 | 不把弹幕当作字幕。登录或地区限制可能导致读取失败 |
| 小红书、微信视频号等 | 读取公开笔记内容，区分公开简介。页面提供直连音视频时在本机转写 | 只提供 App 播放、动态媒体或需要登录时，可补充字幕或音视频 |
| X、知乎、微信公众号、普通文章 | X 公开 oEmbed、页面正文选择器和 [Trafilatura](https://github.com/adbar/trafilatura) | 嵌入内容可能不含串文或完整长帖，可用选中文字补充 |
| PDF、DOCX、PPTX、XLSX、图片、文本 | [pypdf](https://github.com/py-pdf/pypdf)、Office XML、Poppler 和 Tesseract | 提取文字，版式以原件为准。扫描 PDF 单次最多 OCR 25 页，建议分段上传 |
| 音视频、SRT、VTT | [faster-whisper](https://github.com/SYSTRAN/faster-whisper) 在服务器 CPU 上转写，字幕文件直接按时间码读取 | 首次转写需联网下载多语言 base 模型，后续使用本地缓存。音频时长上限 2 小时 |

每次最多 80 MiB，单条文本最多 200 万字符。模型可能误听，OCR 可能漏字。无法读取的格式仍保存原件。一次运行一个后台任务，重启后继续未完成的任务。只提交有权使用的公开链接和文件。

## 独立运行

在此目录执行以下命令，浏览器打开 [本机收藏夹](http://127.0.0.1:3100/)。

```sh
docker compose up -d --build --wait
docker compose exec shelf cat /data/owner-key
```

第二条命令只在本机终端显示首次启动随机生成的访问密码，请妥善保管。也可以在忽略提交的 `.env` 设置独立的 `EXTENSIONS_PASSWORD`，这样会优先使用配置的密码。切换配置后重新创建容器。独立 Compose 仅绑定本机回环地址。远程访问请使用 HTTPS 和安全 Cookie。

MyBlog 在其根目录使用自己的 Compose 文件，服务名为 `extensions`。通过反向代理访问时，保留末尾斜杠，由 Nginx 去掉前缀后转发，`SHELF_PATH` 须等于浏览器访问路径。默认开启 Secure Cookie。MyBlog 的 `extensions-data` 与独立服务的 `shelf-data` 是不同的数据卷。

文件、SQLite 数据库、模型和默认访问密码位于私有卷 `/data`。不要把此目录作为静态资源发布或提交到 Git。备份时先停服务，备份整个卷。不要使用 `docker compose down -v`，它会删除持久数据。此工具面向单人，运行一个副本。

## 可选浏览器插件

1. 打开 Chrome 或 Edge 扩展管理页，启用开发者模式，选择「加载已解压的扩展程序」，选择本仓库的 `browser` 文件夹。
2. 点工具栏中的收藏图标。插件会带入当前链接和标题，选中的文字优先。部分页面还能带入正文或 B 站可用字幕。请核对预填的内容后再保存。
3. 默认目标为 `https://yunlongliu.tech/services/extensions/`。自行部署到其他域名时，同时修改 `browser/save.js` 的目标和 `browser/manifest.json` 中的匹配路径。

插件只有点击时才读取当前页。B 站请求由浏览器直接发给平台，不向收藏夹发送 Cookie。草稿暂存于扩展会话存储，页面收到后移除。收藏网址和正文不会写入跳转地址。

## 测试

Python 3.12，Node.js 22 或以上。以下离线测试不需要模型或平台账号。

```sh
python -m pip install -r requirements.txt
python -m unittest discover -s tests -v
node --test tests/browser.test.mjs
```

浏览器测试用替身验证扩展 API 和平台返回的结构。线上可用性取决于来源是否公开以及服务器能否访问。
