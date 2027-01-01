package com.promptspend.homewidget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.view.View
import android.widget.RemoteViews
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import org.json.JSONObject

/** Draws what the app last left for it. Nothing here goes to the network. */
abstract class HomeWidget(private val layout: Int) : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    val data = try {
      JSONObject(store(context).getString("widget", null) ?: "{}")
    } catch (_: Exception) {
      JSONObject()
    }
    for (id in ids) {
      val views = RemoteViews(context.packageName, layout)
      val checked = data.optString("checkedOn")
      views.setTextViewText(R.id.checked, checkedWords(checked, data.optString("checkedDay")))
      fill(context, views, data)
      manager.updateAppWidget(id, views)
    }
  }

  abstract fun fill(context: Context, views: RemoteViews, data: JSONObject)

  protected fun open(context: Context, address: String): PendingIntent {
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(address)).setPackage(context.packageName)
    return PendingIntent.getActivity(
      context, address.hashCode(), intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  /** "Today" is the day the prices were checked, not the day the widget was drawn. */
  private fun checkedWords(checkedOn: String, day: String): String {
    val today = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { timeZone = TimeZone.getTimeZone("UTC") }.format(Date())
    return when {
      checkedOn.isEmpty() -> ""
      checkedOn == today -> "Checked today"
      else -> "Checked $day"
    }
  }
}

class SavedEstimateWidget : HomeWidget(R.layout.home_widget_saved) {
  override fun fill(context: Context, views: RemoteViews, data: JSONObject) {
    val saved = data.optJSONObject("saved")
    views.setViewVisibility(R.id.filled, if (saved == null) View.GONE else View.VISIBLE)
    views.setViewVisibility(R.id.empty, if (saved == null) View.VISIBLE else View.GONE)
    if (saved == null) {
      views.setTextViewText(R.id.name, "PromptSpend")
      views.setTextViewText(R.id.empty, "Save an estimate in PromptSpend to see its cost here.")
    } else {
      views.setTextViewText(R.id.name, saved.getString("name"))
      views.setTextViewText(R.id.cost, saved.getString("cost"))
      views.setTextViewText(R.id.period, "a month")
      views.setTextViewText(R.id.model, saved.getString("model"))
    }
    views.setOnClickPendingIntent(
      android.R.id.background, open(context, saved?.getString("opens") ?: "promptspend://home"),
    )
  }
}

class WatchingWidget : HomeWidget(R.layout.home_widget_watching) {
  override fun fill(context: Context, views: RemoteViews, data: JSONObject) {
    val watching = data.optJSONArray("watching")
    val count = minOf(watching?.length() ?: 0, 3)
    views.setTextViewText(R.id.name, "Watching")
    views.setViewVisibility(R.id.rows, if (count == 0) View.GONE else View.VISIBLE)
    views.setViewVisibility(R.id.empty, if (count == 0) View.VISIBLE else View.GONE)
    views.setTextViewText(R.id.empty, "Watch a model in PromptSpend to see its price here.")
    views.setOnClickPendingIntent(android.R.id.background, open(context, "promptspend://home"))
    views.removeAllViews(R.id.rows)
    for (at in 0 until count) {
      val model = watching!!.getJSONObject(at)
      val row = RemoteViews(context.packageName, R.layout.home_widget_row)
      row.setViewVisibility(R.id.line, if (at == 0) View.INVISIBLE else View.VISIBLE)
      row.setTextViewText(R.id.model, model.getString("name"))
      row.setTextViewText(R.id.price, model.getString("price"))
      val change = model.optString("change")
      row.setViewVisibility(R.id.change, if (change.isEmpty()) View.GONE else View.VISIBLE)
      row.setTextViewText(R.id.change, change)
      row.setTextColor(
        R.id.change,
        context.getColor(if (model.optBoolean("cheaper")) R.color.home_widget_savings else R.color.home_widget_danger),
      )
      row.setOnClickPendingIntent(R.id.row, open(context, model.getString("opens")))
      views.addView(R.id.rows, row)
    }
  }
}
