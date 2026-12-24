package br.com.zelo.banknotices

import android.app.Notification
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

/** Keeps the notices of the chosen banks that talk about money. Everything else is dropped unread. */
class BankNoticeService : NotificationListenerService() {
  private val recent = LinkedHashMap<String, Long>() // an app may post the same notice again to update it

  override fun onNotificationPosted(sbn: StatusBarNotification?) {
    try {
      if (sbn == null || !NoticeStore.follows(this, sbn.packageName)) return
      if (sbn.notification.flags and Notification.FLAG_GROUP_SUMMARY != 0) return
      val extras = sbn.notification.extras
      val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()?.trim().orEmpty()
      val short = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString()?.trim().orEmpty()
      val long = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString()?.trim().orEmpty()
      val text = listOf(title, if (long.length > short.length) long else short).filter { it.isNotEmpty() }.joinToString("\n").take(500)
      if (!text.contains("R$")) return

      val now = System.currentTimeMillis()
      recent.entries.removeAll { now - it.value > 120_000 }
      if (recent.put(sbn.key + text, now) != null) return
      NoticeStore.add(this, sbn.packageName, text, sbn.postTime)
    } catch (_: Exception) {
      // Never break the phone's notifications, and never write their text to the log.
    }
  }
}
