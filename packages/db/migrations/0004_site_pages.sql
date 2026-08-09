CREATE TABLE "site_pages" (
	"page_key" text NOT NULL,
	"locale" text NOT NULL,
	"eyebrow" text,
	"title" text NOT NULL,
	"lede" text,
	"body" text DEFAULT '' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "site_pages_page_key_locale_pk" PRIMARY KEY("page_key","locale")
);
--> statement-breakpoint
CREATE INDEX "site_pages_page_key_idx" ON "site_pages" USING btree ("page_key");--> statement-breakpoint
INSERT INTO "reserved_paths" ("path", "note") VALUES
	('legal', 'Static page'),
	('affiliate', 'Static page')
ON CONFLICT ("path") DO NOTHING;--> statement-breakpoint
INSERT INTO "site_pages" ("page_key", "locale", "eyebrow", "title", "lede", "body") VALUES
(
	'about',
	'en',
	'A personal archive',
	'About anh.pw',
	'This is the personal site and notebook of Cao Hồng Anh, also known as Brian Cao. It is a place for short notes, longer essays, images, links, code, and things worth keeping.',
	E'## What lives here\n\nEverything is collected in one chronological archive. Use the feed to browse recent entries, or use [Tags](/tags) to follow a recurring thread through the years.\n\n## A work in progress\n\nanh.pw is self-hosted and deliberately small. The site changes as the ideas, tools, and experiments behind it change too.'
),
(
	'about',
	'zh',
	'个人归档',
	'关于 anh.pw',
	'这是曹红英（Brian Cao）的个人网站与笔记本，记录短文、长文、图片、链接、代码以及值得留存的事物。',
	E'## 这里有什么\n\n所有内容按时间汇集在一处。可通过动态浏览最新条目，或通过 [标签](/tags) 追踪多年来的主题。\n\n## 持续建设中\n\nanh.pw 自托管且刻意保持精简，会随背后的想法、工具与实验一同演变。'
),
(
	'about',
	'vi',
	'Kho lưu trữ cá nhân',
	'Về anh.pw',
	'Đây là trang cá nhân và nhật ký của Cao Hồng Anh, còn được gọi là Brian Cao. Nơi ghi lại ghi chú ngắn, bài dài, hình ảnh, liên kết, code và những thứ đáng giữ lại.',
	E'## Có gì ở đây\n\nMọi thứ được gom theo thời gian. Dùng bảng tin để xem bài mới, hoặc dùng [Thẻ](/tags) để theo dõi một chủ đề qua các năm.\n\n## Đang xây dựng\n\nanh.pw tự host và cố ý giữ gọn. Trang web thay đổi cùng ý tưởng, công cụ và thử nghiệm phía sau.'
),
(
	'affiliate',
	'en',
	'Disclosure',
	'Affiliate links',
	'Some links on this site are affiliate links. This page explains what that means, and what it does not.',
	E'## What affiliate links are\n\nAn affiliate link is a normal link with a tracking code. If you click one and later buy something, the company may pay me a small commission. I only share things I would recommend anyway.\n\n## What it costs you\n\nUsing an affiliate link does not cost you extra. The price you see is the same whether you use my link or go directly. The commission comes from the company, not from an added fee on your purchase.\n\n## Independence\n\nAffiliate income helps keep anh.pw running, but it does not buy my opinion. I will not recommend something solely because it pays a commission. If you prefer not to use affiliate links, you can always search for the product or page yourself.'
),
(
	'affiliate',
	'zh',
	'说明',
	'联盟链接',
	'本站部分链接为联盟链接。本页说明这意味着什么，以及不意味着什么。',
	E'## 什么是联盟链接\n\n联盟链接是带有追踪参数的普通链接。如果你点击后购买了相关产品或服务，公司可能会向我支付一小笔佣金。我只会分享自己本来就会推荐的东西。\n\n## 对你意味着什么\n\n使用联盟链接不会让你多付钱。无论你用我的链接还是直接访问，价格都一样。佣金由公司支付，而不是从你的订单里额外收取。\n\n## 独立性\n\n联盟收入有助于维持 anh.pw 的运转，但不会收买我的判断。我不会只因为有佣金就推荐某样东西。如果你不想使用联盟链接，也可以自行搜索对应的产品或页面。'
),
(
	'affiliate',
	'vi',
	'Minh bạch',
	'Liên kết affiliate',
	'Một số liên kết trên site này là liên kết affiliate. Trang này giải thích điều đó nghĩa là gì — và không nghĩa là gì.',
	E'## Liên kết affiliate là gì\n\nLiên kết affiliate là liên kết bình thường kèm mã theo dõi. Nếu bạn nhấp rồi mua hàng sau đó, công ty có thể trả cho tôi một khoản hoa hồng nhỏ. Tôi chỉ chia sẻ những thứ mình vốn đã muốn giới thiệu.\n\n## Chi phí với bạn\n\nDùng liên kết affiliate không làm bạn phải trả thêm. Giá bạn thấy giống nhau dù dùng link của tôi hay vào trực tiếp. Hoa hồng đến từ công ty, không phải phí phụ trên đơn hàng của bạn.\n\n## Tính độc lập\n\nThu nhập affiliate giúp duy trì anh.pw, nhưng không mua được ý kiến của tôi. Tôi sẽ không giới thiệu thứ gì chỉ vì có hoa hồng. Nếu bạn không muốn dùng liên kết affiliate, bạn luôn có thể tự tìm sản phẩm hoặc trang đó.'
),
(
	'legal',
	'en',
	'Terms',
	'Terms of Service',
	'Simple terms for using anh.pw — Brian Cao''s personal site and notebook.',
	E'## What this site is\n\nanh.pw is the personal website and notebook of Brian Cao (Cao Hồng Anh). It shares notes, essays, images, links, code, and other things worth keeping. It is not a company product or commercial service.\n\n## Content ownership\n\nUnless otherwise noted, content on this site belongs to Brian Cao. You may link to it and quote short excerpts with credit. Please do not republish substantial parts without permission.\n\n## Comments and user content\n\nIf you leave a comment or other content, you are responsible for what you post. Do not submit anything unlawful, harmful, or that infringes others'' rights. I may moderate, edit, or remove comments at my discretion.\n\n## No warranties\n\nThis site is provided as-is, for personal sharing. I do not promise that it will always be available, complete, accurate, or free of errors. Use it at your own judgment.\n\n## Limitation of liability\n\nTo the extent allowed by law, Brian Cao is not liable for any loss or damage arising from your use of this site, its content, or links to other sites. This is a personal blog, not professional advice.\n\n## External and affiliate links\n\nLinks to other websites are provided for convenience. I am not responsible for their content or policies. Some links may be affiliate links — see the [Affiliate links](/affiliate) page for details.\n\n## Changes to these terms\n\nI may update these terms from time to time. The version on this page is the current one. Continued use of the site after changes means you accept the updated terms.\n\n## Questions\n\nIf you have questions about these terms, see the [About](/about) page or reach out through the site.'
),
(
	'legal',
	'zh',
	'条款',
	'服务条款',
	'使用 anh.pw（Brian Cao 的个人网站与笔记本）的简明条款。',
	E'## 本站是什么\n\nanh.pw 是 Brian Cao（曹红英）的个人网站与笔记本，分享短文、长文、图片、链接、代码以及其他值得留存的内容。它不是公司产品，也不是商业服务。\n\n## 内容归属\n\n除非另有说明，本站内容归 Brian Cao 所有。你可以链接并在注明出处的情况下引用简短片段。未经许可，请勿大量转载。\n\n## 评论与用户内容\n\n如果你发表评论或其他内容，须对所发内容负责。请勿提交违法、有害或侵犯他人权利的内容。我可以酌情审核、编辑或删除评论。\n\n## 免责声明\n\n本站按「现状」提供，用于个人分享。我不保证网站始终可用、完整、准确或无错误。请自行判断如何使用。\n\n## 责任限制\n\n在法律允许的范围内，Brian Cao 不对因使用本站、其内容或站外链接而产生的任何损失或损害承担责任。这是个人博客，不构成专业建议。\n\n## 外部与联盟链接\n\n指向其他网站的链接仅为方便提供，我对其内容或政策不承担责任。部分链接可能是联盟链接——详见[联盟链接](/affiliate)页面。\n\n## 条款变更\n\n我可能不时更新这些条款。本页所载为现行版本。条款变更后继续使用本站，即表示你接受更新后的条款。\n\n## 疑问\n\n如对本条款有疑问，请查看[关于](/about)页面，或通过本站联系。'
),
(
	'legal',
	'vi',
	'Điều khoản',
	'Điều khoản sử dụng',
	'Điều khoản ngắn gọn khi dùng anh.pw — trang cá nhân và nhật ký của Brian Cao.',
	E'## Trang này là gì\n\nanh.pw là trang web và nhật ký cá nhân của Brian Cao (Cao Hồng Anh). Nơi chia sẻ ghi chú, bài viết, hình ảnh, liên kết, code và những thứ đáng giữ. Đây không phải sản phẩm công ty hay dịch vụ thương mại.\n\n## Quyền sở hữu nội dung\n\nTrừ khi có ghi chú khác, nội dung trên site thuộc về Brian Cao. Bạn có thể liên kết và trích dẫn ngắn có ghi nguồn. Xin đừng đăng lại phần lớn nội dung khi chưa được phép.\n\n## Bình luận và nội dung người dùng\n\nNếu bạn để lại bình luận hoặc nội dung khác, bạn chịu trách nhiệm về những gì mình đăng. Không gửi nội dung bất hợp pháp, gây hại, hoặc xâm phạm quyền của người khác. Tôi có thể kiểm duyệt, chỉnh sửa hoặc gỡ bình luận theo quyết định của mình.\n\n## Không bảo đảm\n\nSite được cung cấp nguyên trạng, để chia sẻ cá nhân. Tôi không hứa site luôn sẵn sàng, đầy đủ, chính xác hay không lỗi. Hãy tự cân nhắc khi sử dụng.\n\n## Giới hạn trách nhiệm\n\nTrong phạm vi pháp luật cho phép, Brian Cao không chịu trách nhiệm về thiệt hại phát sinh từ việc bạn dùng site này, nội dung của nó, hoặc liên kết tới site khác. Đây là blog cá nhân, không phải tư vấn chuyên môn.\n\n## Liên kết ngoài và affiliate\n\nLiên kết tới website khác chỉ để tiện tham khảo. Tôi không chịu trách nhiệm về nội dung hay chính sách của họ. Một số liên kết có thể là affiliate — xem trang [Liên kết affiliate](/affiliate) để biết thêm.\n\n## Thay đổi điều khoản\n\nTôi có thể cập nhật các điều khoản này theo thời gian. Phiên bản trên trang này là phiên bản hiện hành. Tiếp tục dùng site sau khi có thay đổi nghĩa là bạn chấp nhận điều khoản đã cập nhật.\n\n## Câu hỏi\n\nNếu bạn có câu hỏi về các điều khoản này, xem trang [Về anh.pw](/about) hoặc liên hệ qua site.'
);
