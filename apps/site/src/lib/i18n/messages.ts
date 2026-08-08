import type { Locale } from "./locale"

export interface Messages {
  "site.title": string
  "site.description": string

  "nav.feed": string
  "nav.links": string
  "nav.quotes": string
  "nav.tags": string
  "nav.about": string
  "nav.mainMenu": string
  "nav.openMenu": string
  "nav.closeMenu": string
  "nav.main": string
  "nav.login": string
  "nav.signOut": string
  "nav.signedInAs": string
  "nav.dash": string

  "footer.tagline": string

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
  "nav.mainMenu": "Main menu",
  "nav.openMenu": "Open menu",
  "nav.closeMenu": "Close menu",
  "nav.main": "Main",
  "nav.login": "Login",
  "nav.signOut": "Sign out",
  "nav.signedInAs": "Signed in as",
  "nav.dash": "Dashboard",

  "footer.tagline": "Brian Cao’s Online Corner — Made with ❤️ and a bit of magic",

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
  "nav.mainMenu": "主菜单",
  "nav.openMenu": "打开菜单",
  "nav.closeMenu": "关闭菜单",
  "nav.main": "主导航",
  "nav.login": "登录",
  "nav.signOut": "退出",
  "nav.signedInAs": "登录身份",
  "nav.dash": "管理后台",

  "footer.tagline": "Brian Cao 的网络角落 — 用心和一点魔法制作 ❤️",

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
  "nav.mainMenu": "Menu chính",
  "nav.openMenu": "Mở menu",
  "nav.closeMenu": "Đóng menu",
  "nav.main": "Chính",
  "nav.login": "Đăng nhập",
  "nav.signOut": "Đăng xuất",
  "nav.signedInAs": "Đăng nhập với tư cách",
  "nav.dash": "Quản trị",

  "footer.tagline": "Góc online của Brian Cao — Làm bằng ❤️ và một chút phép thuật",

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
