import type { Locale } from "./locale"

export interface Messages {
  "site.title": string
  "site.description": string

  "nav.feed": string
  "nav.links": string
  "nav.quotes": string
  "nav.tags": string
  "nav.about": string
  "nav.affiliate": string
  "nav.legal": string
  "nav.mainMenu": string
  "nav.openMenu": string
  "nav.closeMenu": string
  "nav.main": string
  "nav.login": string
  "nav.signOut": string
  "nav.signedInAs": string
  "nav.dash": string

  "footer.tagline": string
  "footer.release": string
  "footer.releaseTitle": string

  "filter.all": string
  "filter.images": string
  "filter.articles": string
  "filter.links": string
  "filter.quotes": string
  "filter.code": string
  "filter.videos": string
  "filter.contentTypeAria": string

  "type.post": string
  "type.article": string
  "type.image": string
  "type.link": string
  "type.code": string
  "type.video": string
  "type.quote": string

  "feed.filteringBy": string
  "feed.clear": string
  "feed.loadError": string
  "feed.empty": string
  "feed.emptyTryClear": string
  "feed.endMarker": string

  "heatmap.activity": string
  "heatmap.less": string
  "heatmap.more": string
  "heatmap.post": string
  "heatmap.posts": string
  "heatmap.totalPosts": string
  "heatmap.cellAria": string

  "search.placeholder": string
  "search.label": string
  "search.noResults": string
  "search.pages": string
  "search.content": string
  "search.tags": string
  "search.dash": string
  "search.actions": string
  "search.myComments": string
  "search.myPosts": string
  "search.loading": string
  "search.signIn": string
  "search.adminLogin": string
  "search.switchLanguage": string
  "search.viewSite": string
  "search.themeToLight": string
  "search.themeToDark": string

  "me.eyebrow": string
  "me.title": string
  "me.lede": string
  "me.postsHeading": string
  "me.postsEmpty": string
  "me.commentsHeading": string
  "me.commentsEmpty": string
  "me.commentCount": string
  "me.statusApproved": string
  "me.statusPending": string
  "me.statusSpam": string
  "me.viewActivity": string
  "me.latestComment": string

  "tag.cloudAria": string

  "comments.title": string
  "comments.empty": string
  "comments.trusted": string
  "comments.placeholder": string
  "comments.submit": string
  "comments.submitting": string
  "comments.loginPrompt": string
  "comments.loginWith": string
  "comments.commentingAs": string
  "comments.owner": string
  "comments.signOut": string
  "comments.pending": string
  "comments.published": string
  "comments.submitError": string
  "comments.networkError": string

  "theme.toggle": string
  "theme.light": string
  "theme.dark": string

  "copy.label": string
  "copy.copied": string

  "lang.switcher": string

  "a11y.skipToContent": string

  "explore.eyebrow": string

  "about.eyebrow": string
  "about.title": string
  "about.lede": string
  "about.whatLivesHere": string
  "about.whatLivesHereBody1": string
  "about.whatLivesHereBody2": string
  "about.wip": string
  "about.wipBody": string
  "about.back": string

  "affiliate.eyebrow": string
  "affiliate.title": string
  "affiliate.lede": string
  "affiliate.what": string
  "affiliate.whatBody": string
  "affiliate.cost": string
  "affiliate.costBody": string
  "affiliate.independence": string
  "affiliate.independenceBody": string
  "affiliate.back": string

  "legal.eyebrow": string
  "legal.title": string
  "legal.lede": string
  "legal.site": string
  "legal.siteBody": string
  "legal.ownership": string
  "legal.ownershipBody": string
  "legal.comments": string
  "legal.commentsBody": string
  "legal.warranties": string
  "legal.warrantiesBody": string
  "legal.liability": string
  "legal.liabilityBody": string
  "legal.links": string
  "legal.linksBody1": string
  "legal.linksBody2": string
  "legal.changes": string
  "legal.changesBody": string
  "legal.contact": string
  "legal.contactBody1": string
  "legal.contactBody2": string
  "legal.back": string

  "links.title": string
  "links.lede": string
  "links.empty": string
  "links.viewAll": string

  "quotes.title": string
  "quotes.lede": string
  "quotes.empty": string
  "quotes.viewAll": string

  "tags.title": string
  "tags.lede": string
  "tags.empty": string
  "tags.allTagsAria": string
  "tags.item": string
  "tags.items": string

  "error404.title": string
  "error404.description": string
  "error404.heading": string
  "error404.body": string
  "error404.back": string

  "error500.title": string
  "error500.description": string
  "error500.heading": string
  "error500.body": string
  "error500.back": string

  "daily.eyebrow": string
  "daily.empty": string
  "daily.description": string

  "post.preview": string
  "post.backToFeed": string
  "post.edit": string
}

const en: Messages = {
  "site.title": "anh.pw — Brian Cao",
  "site.description":
    "Personal notebook, thoughts, images, and links from Brian Cao (Cao Hồng Anh).",

  "nav.feed": "Feed",
  "nav.links": "Links",
  "nav.quotes": "Quotes",
  "nav.tags": "Tags",
  "nav.about": "About",
  "nav.affiliate": "Affiliate",
  "nav.legal": "Legal",
  "nav.mainMenu": "Main menu",
  "nav.openMenu": "Open menu",
  "nav.closeMenu": "Close menu",
  "nav.main": "Main",
  "nav.login": "Login",
  "nav.signOut": "Sign out",
  "nav.signedInAs": "Signed in as",
  "nav.dash": "Dashboard",

  "footer.tagline": "Brian Cao’s Online Corner",
  "footer.release": "Release",
  "footer.releaseTitle": "Deployed release",

  "filter.all": "All",
  "filter.images": "Images",
  "filter.articles": "Articles",
  "filter.links": "Links",
  "filter.quotes": "Quotes",
  "filter.code": "Code",
  "filter.videos": "Videos",
  "filter.contentTypeAria": "Content type filter",

  "type.post": "Post",
  "type.article": "Article",
  "type.image": "Image",
  "type.link": "Link",
  "type.code": "Code",
  "type.video": "Video",
  "type.quote": "Quote",

  "feed.filteringBy": "Filtering by:",
  "feed.clear": "Clear",
  "feed.loadError": "Could not load feed. Please try again.",
  "feed.empty": "No posts yet.",
  "feed.emptyTryClear": " Try clearing the filter?",
  "feed.endMarker": "— That's all —",

  "heatmap.activity": "Activity",
  "heatmap.less": "Less",
  "heatmap.more": "More",
  "heatmap.post": "post",
  "heatmap.posts": "posts",
  "heatmap.totalPosts": "{count} posts",
  "heatmap.cellAria": "{date}: {count} posts",

  "search.placeholder": "Search title, body, tags…",
  "search.label": "Search",
  "search.noResults": "No results",
  "search.pages": "Pages",
  "search.content": "Content",
  "search.tags": "Tags",
  "search.dash": "Dashboard",
  "search.actions": "Actions",
  "search.myComments": "My comments",
  "search.myPosts": "Posts I commented on",
  "search.loading": "Searching…",
  "search.signIn": "Sign in",
  "search.adminLogin": "Admin login",
  "search.switchLanguage": "Switch language to {lang}",
  "search.viewSite": "View site",
  "search.themeToLight": "Switch to light theme",
  "search.themeToDark": "Switch to dark theme",

  "me.eyebrow": "You",
  "me.title": "My activity",
  "me.lede": "Comments and posts you’ve joined as {name}.",
  "me.postsHeading": "Posts you’ve commented on",
  "me.postsEmpty": "You haven’t commented on any posts yet.",
  "me.commentsHeading": "Your comments",
  "me.commentsEmpty": "No comments yet.",
  "me.commentCount": "{count} comments",
  "me.statusApproved": "Published",
  "me.statusPending": "Pending",
  "me.statusSpam": "Removed",
  "me.viewActivity": "View my activity",
  "me.latestComment": "Latest comment",

  "tag.cloudAria": "Tag cloud",

  "comments.title": "Comments",
  "comments.empty": "No comments yet. Be the first!",
  "comments.trusted": "Trusted",
  "comments.placeholder": "Write a comment…",
  "comments.submit": "Post comment",
  "comments.submitting": "Posting…",
  "comments.loginPrompt": "Sign in to comment:",
  "comments.loginWith": "Continue with",
  "comments.commentingAs": "Commenting as",
  "comments.owner": "Owner",
  "comments.signOut": "Sign out",
  "comments.pending": "Thanks! Your comment is awaiting moderation.",
  "comments.published": "Comment published!",
  "comments.submitError": "Failed to submit comment.",
  "comments.networkError": "Network error. Please try again.",

  "theme.toggle": "Toggle theme",
  "theme.light": "light",
  "theme.dark": "dark",

  "copy.label": "Copy link",
  "copy.copied": "Copied",

  "lang.switcher": "Language",

  "a11y.skipToContent": "Skip to main content",

  "explore.eyebrow": "Explore the archive",

  "about.eyebrow": "A personal archive",
  "about.title": "About anh.pw",
  "about.lede":
    "This is the personal site and notebook of Cao Hồng Anh, also known as Brian Cao. It is a place for short notes, longer essays, images, links, code, and things worth keeping.",
  "about.whatLivesHere": "What lives here",
  "about.whatLivesHereBody1":
    "Everything is collected in one chronological archive. Use the feed to browse recent entries, or use ",
  "about.whatLivesHereBody2": " to follow a recurring thread through the years.",
  "about.wip": "A work in progress",
  "about.wipBody":
    "anh.pw is self-hosted and deliberately small. The site changes as the ideas, tools, and experiments behind it change too.",
  "about.back": "← Back to the feed",

  "affiliate.eyebrow": "Disclosure",
  "affiliate.title": "Affiliate links",
  "affiliate.lede":
    "Some links on this site are affiliate links. This page explains what that means, and what it does not.",
  "affiliate.what": "What affiliate links are",
  "affiliate.whatBody":
    "An affiliate link is a normal link with a tracking code. If you click one and later buy something, the company may pay me a small commission. I only share things I would recommend anyway.",
  "affiliate.cost": "What it costs you",
  "affiliate.costBody":
    "Using an affiliate link does not cost you extra. The price you see is the same whether you use my link or go directly. The commission comes from the company, not from an added fee on your purchase.",
  "affiliate.independence": "Independence",
  "affiliate.independenceBody":
    "Affiliate income helps keep anh.pw running, but it does not buy my opinion. I will not recommend something solely because it pays a commission. If you prefer not to use affiliate links, you can always search for the product or page yourself.",
  "affiliate.back": "← Back to the feed",

  "legal.eyebrow": "Terms",
  "legal.title": "Terms of Service",
  "legal.lede": "Simple terms for using anh.pw — Brian Cao's personal site and notebook.",
  "legal.site": "What this site is",
  "legal.siteBody":
    "anh.pw is the personal website and notebook of Brian Cao (Cao Hồng Anh). It shares notes, essays, images, links, code, and other things worth keeping. It is not a company product or commercial service.",
  "legal.ownership": "Content ownership",
  "legal.ownershipBody":
    "Unless otherwise noted, content on this site belongs to Brian Cao. You may link to it and quote short excerpts with credit. Please do not republish substantial parts without permission.",
  "legal.comments": "Comments and user content",
  "legal.commentsBody":
    "If you leave a comment or other content, you are responsible for what you post. Do not submit anything unlawful, harmful, or that infringes others' rights. I may moderate, edit, or remove comments at my discretion.",
  "legal.warranties": "No warranties",
  "legal.warrantiesBody":
    "This site is provided as-is, for personal sharing. I do not promise that it will always be available, complete, accurate, or free of errors. Use it at your own judgment.",
  "legal.liability": "Limitation of liability",
  "legal.liabilityBody":
    "To the extent allowed by law, Brian Cao is not liable for any loss or damage arising from your use of this site, its content, or links to other sites. This is a personal blog, not professional advice.",
  "legal.links": "External and affiliate links",
  "legal.linksBody1":
    "Links to other websites are provided for convenience. I am not responsible for their content or policies. Some links may be affiliate links — see the ",
  "legal.linksBody2": " page for details.",
  "legal.changes": "Changes to these terms",
  "legal.changesBody":
    "I may update these terms from time to time. The version on this page is the current one. Continued use of the site after changes means you accept the updated terms.",
  "legal.contact": "Questions",
  "legal.contactBody1": "If you have questions about these terms, see the ",
  "legal.contactBody2": " page or reach out through the site.",
  "legal.back": "← Back to the feed",

  "links.title": "Links",
  "links.lede": "Bookmarks and pages worth keeping, collected from across the web.",
  "links.empty": "No links yet.",
  "links.viewAll": "View all in feed →",

  "quotes.title": "Quotes",
  "quotes.lede": "Words and passages worth remembering.",
  "quotes.empty": "No quotes yet.",
  "quotes.viewAll": "View all in feed →",

  "tags.title": "Tags",
  "tags.lede": "Browse the ideas, places, and projects that recur across the site.",
  "tags.empty": "No tags yet. They will appear here as the archive grows.",
  "tags.allTagsAria": "All tags",
  "tags.item": "item",
  "tags.items": "items",

  "error404.title": "Not found — anh.pw",
  "error404.description": "The page you are looking for does not exist on anh.pw.",
  "error404.heading": "Not found",
  "error404.body": "This page does not exist or may have been moved.",
  "error404.back": "← Back to home",

  "error500.title": "Server error — anh.pw",
  "error500.description": "A server error occurred. Please try again later.",
  "error500.heading": "Server error",
  "error500.body": "Sorry, something went wrong. Please try again in a moment.",
  "error500.back": "← Back to home",

  "daily.eyebrow": "Daily archive",
  "daily.empty": "Nothing published on this day.",
  "daily.description": "Content published on {date}",

  "post.preview": "Preview — this {status} is not visible to the public.",
  "post.backToFeed": "← Back to feed",
  "post.edit": "Edit post",
}

const zh: Messages = {
  "site.title": "anh.pw — Brian Cao",
  "site.description": "Brian Cao（曹红英）的个人笔记、想法、图片与链接。",

  "nav.feed": "动态",
  "nav.links": "链接",
  "nav.quotes": "摘录",
  "nav.tags": "标签",
  "nav.about": "关于",
  "nav.affiliate": "联盟链接",
  "nav.legal": "法律条款",
  "nav.mainMenu": "主菜单",
  "nav.openMenu": "打开菜单",
  "nav.closeMenu": "关闭菜单",
  "nav.main": "主导航",
  "nav.login": "登录",
  "nav.signOut": "退出",
  "nav.signedInAs": "登录身份",
  "nav.dash": "管理后台",

  "footer.tagline": "Brian Cao 的网络角落",
  "footer.release": "版本",
  "footer.releaseTitle": "已部署版本",

  "filter.all": "全部",
  "filter.images": "图片",
  "filter.articles": "文章",
  "filter.links": "链接",
  "filter.quotes": "摘录",
  "filter.code": "代码",
  "filter.videos": "视频",
  "filter.contentTypeAria": "内容类型筛选",

  "type.post": "帖子",
  "type.article": "文章",
  "type.image": "图片",
  "type.link": "链接",
  "type.code": "代码",
  "type.video": "视频",
  "type.quote": "摘录",

  "feed.filteringBy": "筛选：",
  "feed.clear": "清除",
  "feed.loadError": "无法加载动态，请重试。",
  "feed.empty": "暂无内容。",
  "feed.emptyTryClear": " 试试清除筛选？",
  "feed.endMarker": "— 到底了 —",

  "heatmap.activity": "活动",
  "heatmap.less": "少",
  "heatmap.more": "多",
  "heatmap.post": "篇",
  "heatmap.posts": "篇",
  "heatmap.totalPosts": "{count} 篇",
  "heatmap.cellAria": "{date}：{count} 篇",

  "search.placeholder": "搜索标题、正文、标签…",
  "search.label": "搜索",
  "search.noResults": "无结果",
  "search.pages": "页面",
  "search.content": "内容",
  "search.tags": "标签",
  "search.dash": "管理后台",
  "search.actions": "操作",
  "search.myComments": "我的评论",
  "search.myPosts": "我评论过的文章",
  "search.loading": "搜索中…",
  "search.signIn": "登录",
  "search.adminLogin": "管理员登录",
  "search.switchLanguage": "切换语言为 {lang}",
  "search.viewSite": "查看网站",
  "search.themeToLight": "切换到浅色主题",
  "search.themeToDark": "切换到深色主题",

  "me.eyebrow": "你",
  "me.title": "我的动态",
  "me.lede": "{name} 参与过的评论与文章。",
  "me.postsHeading": "你评论过的文章",
  "me.postsEmpty": "你还没有评论过任何文章。",
  "me.commentsHeading": "你的评论",
  "me.commentsEmpty": "暂无评论。",
  "me.commentCount": "{count} 条评论",
  "me.statusApproved": "已发布",
  "me.statusPending": "待审核",
  "me.statusSpam": "已移除",
  "me.viewActivity": "查看我的动态",
  "me.latestComment": "最新评论",

  "tag.cloudAria": "标签云",

  "comments.title": "评论",
  "comments.empty": "暂无评论，来抢沙发吧！",
  "comments.trusted": "可信",
  "comments.placeholder": "写下评论…",
  "comments.submit": "发表评论",
  "comments.submitting": "发送中…",
  "comments.loginPrompt": "登录后评论：",
  "comments.loginWith": "使用",
  "comments.commentingAs": "评论身份",
  "comments.owner": "作者",
  "comments.signOut": "退出",
  "comments.pending": "感谢！你的评论正在等待审核。",
  "comments.published": "评论已发布！",
  "comments.submitError": "评论提交失败。",
  "comments.networkError": "网络错误，请重试。",

  "theme.toggle": "切换主题",
  "theme.light": "浅色",
  "theme.dark": "深色",

  "copy.label": "复制链接",
  "copy.copied": "已复制",

  "lang.switcher": "语言",

  "a11y.skipToContent": "跳转到主要内容",

  "explore.eyebrow": "浏览归档",

  "about.eyebrow": "个人归档",
  "about.title": "关于 anh.pw",
  "about.lede":
    "这是曹红英（Brian Cao）的个人网站与笔记本，记录短文、长文、图片、链接、代码以及值得留存的事物。",
  "about.whatLivesHere": "这里有什么",
  "about.whatLivesHereBody1": "所有内容按时间汇集在一处。可通过动态浏览最新条目，或通过 ",
  "about.whatLivesHereBody2": " 追踪多年来的主题。",
  "about.wip": "持续建设中",
  "about.wipBody": "anh.pw 自托管且刻意保持精简，会随背后的想法、工具与实验一同演变。",
  "about.back": "← 返回动态",

  "affiliate.eyebrow": "说明",
  "affiliate.title": "联盟链接",
  "affiliate.lede": "本站部分链接为联盟链接。本页说明这意味着什么，以及不意味着什么。",
  "affiliate.what": "什么是联盟链接",
  "affiliate.whatBody":
    "联盟链接是带有追踪参数的普通链接。如果你点击后购买了相关产品或服务，公司可能会向我支付一小笔佣金。我只会分享自己本来就会推荐的东西。",
  "affiliate.cost": "对你意味着什么",
  "affiliate.costBody":
    "使用联盟链接不会让你多付钱。无论你用我的链接还是直接访问，价格都一样。佣金由公司支付，而不是从你的订单里额外收取。",
  "affiliate.independence": "独立性",
  "affiliate.independenceBody":
    "联盟收入有助于维持 anh.pw 的运转，但不会收买我的判断。我不会只因为有佣金就推荐某样东西。如果你不想使用联盟链接，也可以自行搜索对应的产品或页面。",
  "affiliate.back": "← 返回动态",

  "legal.eyebrow": "条款",
  "legal.title": "服务条款",
  "legal.lede": "使用 anh.pw（Brian Cao 的个人网站与笔记本）的简明条款。",
  "legal.site": "本站是什么",
  "legal.siteBody":
    "anh.pw 是 Brian Cao（曹红英）的个人网站与笔记本，分享短文、长文、图片、链接、代码以及其他值得留存的内容。它不是公司产品，也不是商业服务。",
  "legal.ownership": "内容归属",
  "legal.ownershipBody":
    "除非另有说明，本站内容归 Brian Cao 所有。你可以链接并在注明出处的情况下引用简短片段。未经许可，请勿大量转载。",
  "legal.comments": "评论与用户内容",
  "legal.commentsBody":
    "如果你发表评论或其他内容，须对所发内容负责。请勿提交违法、有害或侵犯他人权利的内容。我可以酌情审核、编辑或删除评论。",
  "legal.warranties": "免责声明",
  "legal.warrantiesBody":
    "本站按「现状」提供，用于个人分享。我不保证网站始终可用、完整、准确或无错误。请自行判断如何使用。",
  "legal.liability": "责任限制",
  "legal.liabilityBody":
    "在法律允许的范围内，Brian Cao 不对因使用本站、其内容或站外链接而产生的任何损失或损害承担责任。这是个人博客，不构成专业建议。",
  "legal.links": "外部与联盟链接",
  "legal.linksBody1":
    "指向其他网站的链接仅为方便提供，我对其内容或政策不承担责任。部分链接可能是联盟链接——详见",
  "legal.linksBody2": "页面。",
  "legal.changes": "条款变更",
  "legal.changesBody":
    "我可能不时更新这些条款。本页所载为现行版本。条款变更后继续使用本站，即表示你接受更新后的条款。",
  "legal.contact": "疑问",
  "legal.contactBody1": "如对本条款有疑问，请查看",
  "legal.contactBody2": "页面，或通过本站联系。",
  "legal.back": "← 返回动态",

  "links.title": "链接",
  "links.lede": "来自网络、值得收藏的书签与页面。",
  "links.empty": "暂无链接。",
  "links.viewAll": "在动态中查看全部 →",

  "quotes.title": "摘录",
  "quotes.lede": "值得记住的文字与段落。",
  "quotes.empty": "暂无摘录。",
  "quotes.viewAll": "在动态中查看全部 →",

  "tags.title": "标签",
  "tags.lede": "浏览网站上反复出现的想法、地点与项目。",
  "tags.empty": "暂无标签，归档增长后会出现在这里。",
  "tags.allTagsAria": "全部标签",
  "tags.item": "条",
  "tags.items": "条",

  "error404.title": "未找到 — anh.pw",
  "error404.description": "你访问的页面在 anh.pw 上不存在。",
  "error404.heading": "未找到",
  "error404.body": "该页面不存在或可能已移动。",
  "error404.back": "← 返回首页",

  "error500.title": "服务器错误 — anh.pw",
  "error500.description": "服务器发生错误，请稍后重试。",
  "error500.heading": "服务器错误",
  "error500.body": "抱歉，出了点问题，请稍后再试。",
  "error500.back": "← 返回首页",

  "daily.eyebrow": "每日归档",
  "daily.empty": "这一天没有发布内容。",
  "daily.description": "{date} 发布的内容",

  "post.preview": "预览 — 此 {status} 内容对公众不可见。",
  "post.backToFeed": "← 返回动态",
  "post.edit": "编辑",
}

const vi: Messages = {
  "site.title": "anh.pw — Brian Cao",
  "site.description":
    "Nhật ký cá nhân, suy nghĩ, hình ảnh và liên kết của Cao Hồng Anh (Brian Cao).",

  "nav.feed": "Bảng tin",
  "nav.links": "Liên kết",
  "nav.quotes": "Trích dẫn",
  "nav.tags": "Thẻ",
  "nav.about": "Giới thiệu",
  "nav.affiliate": "Affiliate",
  "nav.legal": "Pháp lý",
  "nav.mainMenu": "Menu chính",
  "nav.openMenu": "Mở menu",
  "nav.closeMenu": "Đóng menu",
  "nav.main": "Chính",
  "nav.login": "Đăng nhập",
  "nav.signOut": "Đăng xuất",
  "nav.signedInAs": "Đăng nhập với tư cách",
  "nav.dash": "Quản trị",

  "footer.tagline": "Góc online của Brian Cao",
  "footer.release": "Phiên bản",
  "footer.releaseTitle": "Phiên bản đã triển khai",

  "filter.all": "Tất cả",
  "filter.images": "Ảnh",
  "filter.articles": "Bài viết",
  "filter.links": "Liên kết",
  "filter.quotes": "Trích dẫn",
  "filter.code": "Code",
  "filter.videos": "Video",
  "filter.contentTypeAria": "Lọc loại nội dung",

  "type.post": "Bài ngắn",
  "type.article": "Bài viết",
  "type.image": "Ảnh",
  "type.link": "Liên kết",
  "type.code": "Code",
  "type.video": "Video",
  "type.quote": "Trích dẫn",

  "feed.filteringBy": "Đang lọc:",
  "feed.clear": "Xóa",
  "feed.loadError": "Không tải được bảng tin. Vui lòng thử lại.",
  "feed.empty": "Chưa có bài viết nào.",
  "feed.emptyTryClear": " Thử bỏ bộ lọc?",
  "feed.endMarker": "— Hết rồi —",

  "heatmap.activity": "Hoạt động",
  "heatmap.less": "Ít",
  "heatmap.more": "Nhiều",
  "heatmap.post": "bài",
  "heatmap.posts": "bài",
  "heatmap.totalPosts": "{count} bài",
  "heatmap.cellAria": "{date}: {count} bài",

  "search.placeholder": "Tìm tiêu đề, nội dung, thẻ…",
  "search.label": "Tìm kiếm",
  "search.noResults": "Không có kết quả",
  "search.pages": "Trang",
  "search.content": "Nội dung",
  "search.tags": "Thẻ",
  "search.dash": "Quản trị",
  "search.actions": "Thao tác",
  "search.myComments": "Bình luận của tôi",
  "search.myPosts": "Bài tôi đã bình luận",
  "search.loading": "Đang tìm…",
  "search.signIn": "Đăng nhập",
  "search.adminLogin": "Đăng nhập quản trị",
  "search.switchLanguage": "Đổi ngôn ngữ sang {lang}",
  "search.viewSite": "Xem trang",
  "search.themeToLight": "Chuyển sang giao diện sáng",
  "search.themeToDark": "Chuyển sang giao diện tối",

  "me.eyebrow": "Bạn",
  "me.title": "Hoạt động của tôi",
  "me.lede": "Bình luận và bài bạn đã tham gia với tư cách {name}.",
  "me.postsHeading": "Bài bạn đã bình luận",
  "me.postsEmpty": "Bạn chưa bình luận bài nào.",
  "me.commentsHeading": "Bình luận của bạn",
  "me.commentsEmpty": "Chưa có bình luận.",
  "me.commentCount": "{count} bình luận",
  "me.statusApproved": "Đã đăng",
  "me.statusPending": "Chờ duyệt",
  "me.statusSpam": "Đã gỡ",
  "me.viewActivity": "Xem hoạt động của tôi",
  "me.latestComment": "Bình luận mới nhất",

  "tag.cloudAria": "Đám mây thẻ",

  "comments.title": "Bình luận",
  "comments.empty": "Chưa có bình luận nào. Hãy là người đầu tiên!",
  "comments.trusted": "Tin cậy",
  "comments.placeholder": "Viết bình luận…",
  "comments.submit": "Gửi bình luận",
  "comments.submitting": "Đang gửi…",
  "comments.loginPrompt": "Đăng nhập để bình luận:",
  "comments.loginWith": "Tiếp tục với",
  "comments.commentingAs": "Bình luận với tư cách",
  "comments.owner": "Chủ trang",
  "comments.signOut": "Đăng xuất",
  "comments.pending": "Cảm ơn bạn! Bình luận đang chờ anh Brian duyệt 🙏",
  "comments.published": "Bình luận đã được đăng!",
  "comments.submitError": "Gửi bình luận thất bại.",
  "comments.networkError": "Lỗi mạng. Vui lòng thử lại.",

  "theme.toggle": "Đổi giao diện",
  "theme.light": "sáng",
  "theme.dark": "tối",

  "copy.label": "Sao chép liên kết",
  "copy.copied": "Đã sao chép",

  "lang.switcher": "Ngôn ngữ",

  "a11y.skipToContent": "Chuyển đến nội dung chính",

  "explore.eyebrow": "Khám phá kho lưu trữ",

  "about.eyebrow": "Kho lưu trữ cá nhân",
  "about.title": "Về anh.pw",
  "about.lede":
    "Đây là trang cá nhân và nhật ký của Cao Hồng Anh, còn được gọi là Brian Cao. Nơi ghi lại ghi chú ngắn, bài dài, hình ảnh, liên kết, code và những thứ đáng giữ lại.",
  "about.whatLivesHere": "Có gì ở đây",
  "about.whatLivesHereBody1":
    "Mọi thứ được gom theo thời gian. Dùng bảng tin để xem bài mới, hoặc dùng ",
  "about.whatLivesHereBody2": " để theo dõi một chủ đề qua các năm.",
  "about.wip": "Đang xây dựng",
  "about.wipBody":
    "anh.pw tự host và cố ý giữ gọn. Trang web thay đổi cùng ý tưởng, công cụ và thử nghiệm phía sau.",
  "about.back": "← Về bảng tin",

  "affiliate.eyebrow": "Minh bạch",
  "affiliate.title": "Liên kết affiliate",
  "affiliate.lede":
    "Một số liên kết trên site này là liên kết affiliate. Trang này giải thích điều đó nghĩa là gì — và không nghĩa là gì.",
  "affiliate.what": "Liên kết affiliate là gì",
  "affiliate.whatBody":
    "Liên kết affiliate là liên kết bình thường kèm mã theo dõi. Nếu bạn nhấp rồi mua hàng sau đó, công ty có thể trả cho tôi một khoản hoa hồng nhỏ. Tôi chỉ chia sẻ những thứ mình vốn đã muốn giới thiệu.",
  "affiliate.cost": "Chi phí với bạn",
  "affiliate.costBody":
    "Dùng liên kết affiliate không làm bạn phải trả thêm. Giá bạn thấy giống nhau dù dùng link của tôi hay vào trực tiếp. Hoa hồng đến từ công ty, không phải phí phụ trên đơn hàng của bạn.",
  "affiliate.independence": "Tính độc lập",
  "affiliate.independenceBody":
    "Thu nhập affiliate giúp duy trì anh.pw, nhưng không mua được ý kiến của tôi. Tôi sẽ không giới thiệu thứ gì chỉ vì có hoa hồng. Nếu bạn không muốn dùng liên kết affiliate, bạn luôn có thể tự tìm sản phẩm hoặc trang đó.",
  "affiliate.back": "← Về bảng tin",

  "legal.eyebrow": "Điều khoản",
  "legal.title": "Điều khoản sử dụng",
  "legal.lede": "Điều khoản ngắn gọn khi dùng anh.pw — trang cá nhân và nhật ký của Brian Cao.",
  "legal.site": "Trang này là gì",
  "legal.siteBody":
    "anh.pw là trang web và nhật ký cá nhân của Brian Cao (Cao Hồng Anh). Nơi chia sẻ ghi chú, bài viết, hình ảnh, liên kết, code và những thứ đáng giữ. Đây không phải sản phẩm công ty hay dịch vụ thương mại.",
  "legal.ownership": "Quyền sở hữu nội dung",
  "legal.ownershipBody":
    "Trừ khi có ghi chú khác, nội dung trên site thuộc về Brian Cao. Bạn có thể liên kết và trích dẫn ngắn có ghi nguồn. Xin đừng đăng lại phần lớn nội dung khi chưa được phép.",
  "legal.comments": "Bình luận và nội dung người dùng",
  "legal.commentsBody":
    "Nếu bạn để lại bình luận hoặc nội dung khác, bạn chịu trách nhiệm về những gì mình đăng. Không gửi nội dung bất hợp pháp, gây hại, hoặc xâm phạm quyền của người khác. Tôi có thể kiểm duyệt, chỉnh sửa hoặc gỡ bình luận theo quyết định của mình.",
  "legal.warranties": "Không bảo đảm",
  "legal.warrantiesBody":
    "Site được cung cấp nguyên trạng, để chia sẻ cá nhân. Tôi không hứa site luôn sẵn sàng, đầy đủ, chính xác hay không lỗi. Hãy tự cân nhắc khi sử dụng.",
  "legal.liability": "Giới hạn trách nhiệm",
  "legal.liabilityBody":
    "Trong phạm vi pháp luật cho phép, Brian Cao không chịu trách nhiệm về thiệt hại phát sinh từ việc bạn dùng site này, nội dung của nó, hoặc liên kết tới site khác. Đây là blog cá nhân, không phải tư vấn chuyên môn.",
  "legal.links": "Liên kết ngoài và affiliate",
  "legal.linksBody1":
    "Liên kết tới website khác chỉ để tiện tham khảo. Tôi không chịu trách nhiệm về nội dung hay chính sách của họ. Một số liên kết có thể là affiliate — xem trang ",
  "legal.linksBody2": " để biết thêm.",
  "legal.changes": "Thay đổi điều khoản",
  "legal.changesBody":
    "Tôi có thể cập nhật các điều khoản này theo thời gian. Phiên bản trên trang này là phiên bản hiện hành. Tiếp tục dùng site sau khi có thay đổi nghĩa là bạn chấp nhận điều khoản đã cập nhật.",
  "legal.contact": "Câu hỏi",
  "legal.contactBody1": "Nếu bạn có câu hỏi về các điều khoản này, xem trang ",
  "legal.contactBody2": " hoặc liên hệ qua site.",
  "legal.back": "← Về bảng tin",

  "links.title": "Liên kết",
  "links.lede": "Dấu trang và trang đáng giữ, thu thập từ khắp web.",
  "links.empty": "Chưa có liên kết nào.",
  "links.viewAll": "Xem tất cả trên bảng tin →",

  "quotes.title": "Trích dẫn",
  "quotes.lede": "Những câu chữ và đoạn trích đáng nhớ.",
  "quotes.empty": "Chưa có trích dẫn nào.",
  "quotes.viewAll": "Xem tất cả trên bảng tin →",

  "tags.title": "Thẻ",
  "tags.lede": "Duyệt các ý tưởng, địa điểm và dự án lặp lại trên site.",
  "tags.empty": "Chưa có thẻ nào. Chúng sẽ xuất hiện khi kho lưu trữ lớn hơn.",
  "tags.allTagsAria": "Tất cả thẻ",
  "tags.item": "mục",
  "tags.items": "mục",

  "error404.title": "Không tìm thấy — anh.pw",
  "error404.description": "Trang bạn tìm không tồn tại trên anh.pw.",
  "error404.heading": "Không tìm thấy",
  "error404.body": "Trang này không tồn tại hoặc đã được chuyển đi.",
  "error404.back": "← Về trang chủ",

  "error500.title": "Lỗi máy chủ — anh.pw",
  "error500.description": "Đã xảy ra lỗi trên máy chủ. Vui lòng thử lại sau.",
  "error500.heading": "Lỗi máy chủ",
  "error500.body": "Xin lỗi, có lỗi xảy ra. Vui lòng thử lại sau một chút.",
  "error500.back": "← Về trang chủ",

  "daily.eyebrow": "Lưu trữ theo ngày",
  "daily.empty": "Không có bài nào được đăng trong ngày này.",
  "daily.description": "Nội dung đăng ngày {date}",

  "post.preview": "Xem trước — {status} này chưa công khai.",
  "post.backToFeed": "← Về bảng tin",
  "post.edit": "Chỉnh sửa",
}

export const MESSAGES: Record<Locale, Messages> = { en, zh, vi }

export type MessageKey = keyof Messages
