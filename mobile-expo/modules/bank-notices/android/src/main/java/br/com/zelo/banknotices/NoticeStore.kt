package br.com.zelo.banknotices

import android.content.Context
import android.util.AtomicFile
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.UUID

/**
 * What waits for the person to check. One small file inside the app, left out of the phone's backup.
 * It is never sent anywhere: the app reads it and deletes each notice once it is dealt with.
 */
internal object NoticeStore {
  private const val MAX = 100

  private fun file(context: Context) = AtomicFile(File(context.noBackupFilesDir, "bank-notices.json"))

  private fun load(context: Context): JSONObject =
    try { JSONObject(String(file(context).readFully(), Charsets.UTF_8)) } catch (_: Exception) { JSONObject() }

  private fun save(context: Context, data: JSONObject) {
    val f = file(context)
    val out = f.startWrite()
    try {
      out.write(data.toString().toByteArray(Charsets.UTF_8))
      f.finishWrite(out)
    } catch (e: Exception) {
      f.failWrite(out)
      throw e
    }
  }

  @Synchronized
  fun read(context: Context): String = load(context).toString()

  /** The account that turned it on, and its banks. Another account, or no bank, starts from nothing. */
  @Synchronized
  fun setup(context: Context, owner: String, packages: List<String>) {
    if (packages.isEmpty()) { file(context).delete(); return }
    val old = load(context)
    val items = JSONArray()
    if (old.optString("owner") == owner) {
      val before = old.optJSONArray("items") ?: JSONArray()
      for (i in 0 until before.length()) before.getJSONObject(i).let { if (it.optString("pkg") in packages) items.put(it) }
    }
    save(context, JSONObject().put("owner", owner).put("packages", JSONArray(packages)).put("items", items))
  }

  @Synchronized
  fun follows(context: Context, pkg: String): Boolean {
    val list = load(context).optJSONArray("packages") ?: return false
    return (0 until list.length()).any { list.optString(it) == pkg }
  }

  @Synchronized
  fun add(context: Context, pkg: String, text: String, at: Long) {
    val data = load(context)
    val old = data.optJSONArray("items") ?: JSONArray()
    val items = JSONArray()
    for (i in maxOf(0, old.length() - MAX + 1) until old.length()) items.put(old.get(i))
    items.put(JSONObject().put("id", UUID.randomUUID().toString()).put("pkg", pkg).put("text", text).put("at", at))
    save(context, data.put("items", items))
  }

  @Synchronized
  fun remove(context: Context, ids: List<String>) {
    val data = load(context)
    val old = data.optJSONArray("items") ?: return
    val items = JSONArray()
    for (i in 0 until old.length()) old.getJSONObject(i).let { if (it.optString("id") !in ids) items.put(it) }
    save(context, data.put("items", items))
  }
}
