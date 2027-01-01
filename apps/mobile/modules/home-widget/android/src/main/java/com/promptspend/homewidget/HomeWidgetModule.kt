package com.promptspend.homewidget

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class HomeWidgetModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("HomeWidget")

    Function("show") { data: String ->
      val context = appContext.reactContext
      if (context != null) {
        store(context).edit().putString("widget", data).apply()
        val manager = AppWidgetManager.getInstance(context)
        for (widget in listOf(SavedEstimateWidget(), WatchingWidget())) {
          val ids = manager.getAppWidgetIds(ComponentName(context, widget.javaClass))
          if (ids.isNotEmpty()) widget.onUpdate(context, manager, ids)
        }
      }
    }
  }
}

internal fun store(context: Context) =
  context.getSharedPreferences("home-widget", Context.MODE_PRIVATE)
