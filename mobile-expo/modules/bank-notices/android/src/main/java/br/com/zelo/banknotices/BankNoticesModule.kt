package br.com.zelo.banknotices

import android.content.ActivityNotFoundException
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.provider.Settings
import android.service.notification.NotificationListenerService
import androidx.core.app.NotificationManagerCompat
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class BankNoticesModule : Module() {
  private val context: Context
    get() = requireNotNull(appContext.reactContext) { "The app is closed" }.applicationContext

  private fun allowed() = context.packageName in NotificationManagerCompat.getEnabledListenerPackages(context)

  override fun definition() = ModuleDefinition {
    Name("BankNotices")

    Function("hasAccess") { allowed() }

    /** Which of these apps are on the phone. */
    Function("installed") { packages: List<String> ->
      packages.filter { p -> runCatching { context.packageManager.getPackageInfo(p, 0) }.isSuccess }
    }

    Function("setup") { owner: String, packages: List<String> ->
      NoticeStore.setup(context, owner, packages)
      if (packages.isNotEmpty() && allowed()) {
        NotificationListenerService.requestRebind(ComponentName(context, BankNoticeService::class.java))
      }
    }

    Function("read") { NoticeStore.read(context) }

    Function("remove") { ids: List<String> -> NoticeStore.remove(context, ids) }

    /** The phone's own page, where only the person can allow it. */
    Function("openAccess") {
      val service = ComponentName(context, BankNoticeService::class.java).flattenToString()
      val list = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        val page = Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS)
          .putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, service)
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try { context.startActivity(page) } catch (_: ActivityNotFoundException) { context.startActivity(list) }
      } else {
        context.startActivity(list)
      }
    }
  }
}
