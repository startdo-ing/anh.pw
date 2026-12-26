/**
 * Offline for /notes (workstream F).
 *
 * Owned by its feature team. Add keys to `en`, then to `zh` and `vi`: both
 * are typed against `en`, so a missing or misspelt key is a type error, and
 * `modules.test.ts` checks the same at runtime. Prefix keys with the feature
 * name (`offline.…`) so catalogues never collide.
 */
export const en = {
  "offline.bar.offline": "Offline",
  "offline.bar.asOf": "showing your notes as of {time}",
  "offline.bar.noCopy": "no copy of your notes is on this device yet",
  "offline.bar.waiting": "{count} waiting to be sent",
  "offline.bar.syncing": "Sending {count}…",
  "offline.bar.failed": "{count} could not be saved",
  "offline.bar.signedOut": "You are signed out. The copy on this device was deleted.",
  "offline.bar.signIn": "Sign in",
  "offline.bar.details": "Details",
  "offline.panel.title": "Offline",
  "offline.panel.empty":
    "Nothing is waiting. New notes, ticked tasks and habit check-ins made offline appear here until they are sent.",
  "offline.panel.sendNow": "Send now",
  "offline.panel.brief": "Read the latest brief",
  "offline.panel.scope":
    "Kept on this device: recent and pinned notes, open tasks, 30 days of schedule, habits and the Inbox. Notes in locked Spaces are never kept.",
  "offline.item.waiting": "Waiting",
  "offline.item.failed": "Not saved: {reason}",
  "offline.item.failedServer": "the server keeps failing",
  "offline.item.retry": "Try again",
  "offline.item.discard": "Discard",
  "offline.item.discardConfirm": "Discard this change? It has not been saved anywhere else.",
  "offline.kind.note.create": "New note",
  "offline.kind.inbox.create": "Inbox note",
  "offline.kind.task.toggle": "Task",
  "offline.kind.task.status": "Task",
  "offline.kind.habit.checkin": "Habit check-in",
  "offline.brief.title": "Brief for {date}",
  "offline.brief.none": "No brief is kept on this device.",
  "offline.brief.close": "Close",
  "offline.view.title": "{name} needs a connection",
  "offline.view.body":
    "This view is not part of the copy on this device. It opens by itself when you are back online.",
  "offline.view.back": "Open the timeline",
  "offline.blocked.unsupported":
    "You are offline, so nothing was changed. Try again when you are connected.",
  "offline.blocked.space":
    "Notes for this Space are not kept on this device, because it is locked or new. Keep the text open and save it when you are online.",
  "offline.blocked.not_in_copy":
    "This note is not in the copy on this device, so it cannot be ticked offline.",
  "offline.blocked.protected": "A note with a password can only be saved online.",
  "offline.blocked.too_large":
    "This note is too long to keep until you are online. Save it when you are connected.",
  "offline.blocked.queue_full": "Too many changes are waiting. Go online so they can be sent.",
  "offline.edit.readOnly":
    "Existing notes are read-only offline, so an edit cannot overwrite a newer version. New notes and ticking tasks still work.",
  "offline.dropped":
    "{count} changes made offline were deleted when the session ended, before they could be sent.",
  "offline.signOut.confirm":
    "{count} changes are still waiting to be sent. Signing out deletes them from this device. Sign out anyway?",
  "offline.settings.scope": "What is kept",
  "offline.settings.status": "On this device",
  "offline.settings.status.none": "Nothing is stored on this device.",
  "offline.settings.status.copy": "{notes} notes, as of {time}",
  "offline.settings.status.waiting": "{count} changes waiting to be sent",
  "offline.settings.clear": "Delete from this device",
  "offline.settings.clear.hint": "A new copy is made the next time you open Notes online.",
  "offline.settings.clear.confirm":
    "{count} changes have not been sent yet and will be lost. Delete anyway?",
}

export const zh: Record<keyof typeof en, string> = {
  "offline.bar.offline": "离线",
  "offline.bar.asOf": "显示 {time} 时的笔记",
  "offline.bar.noCopy": "此设备上还没有笔记副本",
  "offline.bar.waiting": "{count} 项等待发送",
  "offline.bar.syncing": "正在发送 {count} 项…",
  "offline.bar.failed": "{count} 项未能保存",
  "offline.bar.signedOut": "您已退出登录。此设备上的副本已删除。",
  "offline.bar.signIn": "登录",
  "offline.bar.details": "详情",
  "offline.panel.title": "离线使用",
  "offline.panel.empty":
    "没有等待发送的内容。离线时新建的笔记、勾选的任务和习惯打卡会显示在这里，直到发送完成。",
  "offline.panel.sendNow": "立即发送",
  "offline.panel.brief": "阅读最新简报",
  "offline.panel.scope":
    "此设备保存：近期和置顶笔记、未完成任务、30 天日程、习惯和收件箱。已锁定空间的笔记绝不保存。",
  "offline.item.waiting": "等待中",
  "offline.item.failed": "未保存：{reason}",
  "offline.item.failedServer": "服务器持续出错",
  "offline.item.retry": "重试",
  "offline.item.discard": "放弃",
  "offline.item.discardConfirm": "要放弃这项更改吗？它没有保存在其他地方。",
  "offline.kind.note.create": "新笔记",
  "offline.kind.inbox.create": "收件箱笔记",
  "offline.kind.task.toggle": "任务",
  "offline.kind.task.status": "任务",
  "offline.kind.habit.checkin": "习惯打卡",
  "offline.brief.title": "{date} 的简报",
  "offline.brief.none": "此设备上没有保存简报。",
  "offline.brief.close": "关闭",
  "offline.view.title": "{name}需要网络连接",
  "offline.view.body": "此视图不在本设备的副本中。恢复连接后会自动打开。",
  "offline.view.back": "打开时间线",
  "offline.blocked.unsupported": "当前离线，未做任何更改。连接后请重试。",
  "offline.blocked.space":
    "此空间已锁定或是新空间，其笔记不会保存在本设备上。请保留文本，联网后再保存。",
  "offline.blocked.not_in_copy": "这条笔记不在本设备的副本中，离线时无法勾选。",
  "offline.blocked.protected": "带密码的笔记只能在线保存。",
  "offline.blocked.too_large": "这条笔记太长，无法暂存。请联网后保存。",
  "offline.blocked.queue_full": "等待发送的更改过多。请联网以便发送。",
  "offline.edit.readOnly": "离线时已有笔记为只读，以免覆盖较新的版本。仍可新建笔记和勾选任务。",
  "offline.dropped": "会话结束时，{count} 项离线更改在发送前已被删除。",
  "offline.signOut.confirm":
    "还有 {count} 项更改等待发送。退出登录会将其从此设备删除。仍要退出吗？",
  "offline.settings.scope": "保存的内容",
  "offline.settings.status": "此设备",
  "offline.settings.status.none": "此设备上未保存任何内容。",
  "offline.settings.status.copy": "{notes} 条笔记，截至 {time}",
  "offline.settings.status.waiting": "{count} 项更改等待发送",
  "offline.settings.clear": "从此设备删除",
  "offline.settings.clear.hint": "下次在线打开笔记时会重新生成副本。",
  "offline.settings.clear.confirm": "还有 {count} 项更改未发送，删除后将丢失。仍要删除吗？",
}

export const vi: Record<keyof typeof en, string> = {
  "offline.bar.offline": "Ngoại tuyến",
  "offline.bar.asOf": "đang xem bản lưu lúc {time}",
  "offline.bar.noCopy": "máy này chưa có bản lưu ghi chú",
  "offline.bar.waiting": "{count} thay đổi chờ gửi",
  "offline.bar.syncing": "Đang gửi {count} thay đổi…",
  "offline.bar.failed": "{count} thay đổi chưa lưu được",
  "offline.bar.signedOut": "Bạn đã đăng xuất. Bản lưu trên máy này đã được xóa.",
  "offline.bar.signIn": "Đăng nhập",
  "offline.bar.details": "Chi tiết",
  "offline.panel.title": "Dùng ngoại tuyến",
  "offline.panel.empty":
    "Không có gì đang chờ. Ghi chú mới, việc đã đánh dấu và thói quen đã check-in khi ngoại tuyến sẽ nằm ở đây cho đến khi gửi xong.",
  "offline.panel.sendNow": "Gửi ngay",
  "offline.panel.brief": "Đọc bản tin gần nhất",
  "offline.panel.scope":
    "Máy này lưu: ghi chú gần đây và đã ghim, việc chưa xong, lịch 30 ngày tới, thói quen và Hộp thư đến. Ghi chú trong Không gian bị khóa không bao giờ được lưu.",
  "offline.item.waiting": "Đang chờ",
  "offline.item.failed": "Chưa lưu được: {reason}",
  "offline.item.failedServer": "máy chủ liên tục báo lỗi",
  "offline.item.retry": "Thử lại",
  "offline.item.discard": "Bỏ",
  "offline.item.discardConfirm": "Bỏ thay đổi này? Nó chưa được lưu ở nơi nào khác.",
  "offline.kind.note.create": "Ghi chú mới",
  "offline.kind.inbox.create": "Ghi chú vào Hộp thư đến",
  "offline.kind.task.toggle": "Công việc",
  "offline.kind.task.status": "Công việc",
  "offline.kind.habit.checkin": "Check-in thói quen",
  "offline.brief.title": "Bản tin ngày {date}",
  "offline.brief.none": "Máy này chưa lưu bản tin nào.",
  "offline.brief.close": "Đóng",
  "offline.view.title": "{name} cần có kết nối mạng",
  "offline.view.body": "Mục này không nằm trong bản lưu trên máy. Khi có mạng lại, nó sẽ tự mở.",
  "offline.view.back": "Mở dòng thời gian",
  "offline.blocked.unsupported":
    "Bạn đang ngoại tuyến nên chưa có gì thay đổi. Hãy thử lại khi có mạng.",
  "offline.blocked.space":
    "Không gian này bị khóa hoặc còn mới nên ghi chú của nó không được lưu trên máy. Hãy giữ nội dung đang mở và lưu lại khi có mạng.",
  "offline.blocked.not_in_copy":
    "Ghi chú này không có trong bản lưu trên máy nên không thể đánh dấu khi ngoại tuyến.",
  "offline.blocked.protected": "Ghi chú có mật khẩu chỉ lưu được khi có mạng.",
  "offline.blocked.too_large": "Ghi chú này quá dài để giữ tạm trên máy. Hãy lưu khi có mạng.",
  "offline.blocked.queue_full": "Có quá nhiều thay đổi đang chờ. Hãy kết nối mạng để gửi đi.",
  "offline.edit.readOnly":
    "Khi ngoại tuyến, ghi chú đã có chỉ xem được, để không ghi đè lên bản mới hơn. Bạn vẫn tạo ghi chú mới và đánh dấu việc được.",
  "offline.dropped":
    "{count} thay đổi tạo khi ngoại tuyến đã bị xóa khi phiên đăng nhập kết thúc, trước khi kịp gửi.",
  "offline.signOut.confirm":
    "Còn {count} thay đổi chưa gửi. Đăng xuất sẽ xóa chúng khỏi máy này. Bạn vẫn muốn đăng xuất?",
  "offline.settings.scope": "Những gì được lưu",
  "offline.settings.status": "Trên máy này",
  "offline.settings.status.none": "Chưa lưu gì trên máy này.",
  "offline.settings.status.copy": "{notes} ghi chú, tính đến {time}",
  "offline.settings.status.waiting": "{count} thay đổi đang chờ gửi",
  "offline.settings.clear": "Xóa khỏi máy này",
  "offline.settings.clear.hint": "Lần tới bạn mở Ghi chú khi có mạng, bản lưu mới sẽ được tạo.",
  "offline.settings.clear.confirm": "{count} thay đổi chưa được gửi và sẽ mất. Vẫn xóa?",
}
