package com.wifigallery.server

import android.content.ContentUris
import android.content.Context
import android.graphics.Bitmap
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import android.util.Size
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.text.SimpleDateFormat
import java.util.*

class MediaStoreManager(private val context: Context) {

    private val dateFormat = SimpleDateFormat("MMMM d, yyyy", Locale.getDefault())

    fun getAlbums(): String {
        val albumsMap = mutableMapOf<String, Int>()
        val projection = arrayOf(
            MediaStore.MediaColumns.BUCKET_DISPLAY_NAME
        )

        // Query Images
        queryBuckets(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, projection, albumsMap)
        // Query Videos
        queryBuckets(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, projection, albumsMap)

        val jsonArray = JSONArray()
        for ((name, count) in albumsMap) {
            val obj = JSONObject()
            obj.put("id", name)
            obj.put("name", name)
            obj.put("count", count)
            obj.put("icon", when (name) {
                "Camera", "DCIM" -> "📷"
                "WhatsApp", "WhatsApp Images", "WhatsApp Video" -> "💬"
                "Screenshots" -> "📱"
                "Download", "Downloads" -> "📥"
                "Movies", "Videos" -> "🎬"
                else -> "📁"
            })
            jsonArray.put(obj)
        }
        return jsonArray.toString()
    }

    private fun queryBuckets(uri: Uri, projection: Array<String>, map: MutableMap<String, Int>) {
        try {
            context.contentResolver.query(uri, projection, null, null, null)?.use { cursor ->
                val bucketColumn = cursor.getColumnIndexOrThrow(MediaStore.MediaColumns.BUCKET_DISPLAY_NAME)
                while (cursor.moveToNext()) {
                    val bucket = cursor.getString(bucketColumn) ?: "Other"
                    map[bucket] = (map[bucket] ?: 0) + 1
                }
            }
        } catch (e: Exception) {
            e.printStackTrace()
        }
    }

    fun getMediaList(albumFilter: String = "all", limit: Int = 100, offset: Int = 0): String {
        val mediaList = mutableListOf<JSONObject>()

        // Fetch Images & Videos
        if (albumFilter != "Videos") {
            fetchFromUri(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, "image", albumFilter, mediaList)
        }
        fetchFromUri(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, "video", albumFilter, mediaList)

        // Sort descending by date
        mediaList.sortByDescending { it.optLong("dateTimestamp", 0L) }

        val totalCount = mediaList.size
        val safeOffset = offset.coerceAtLeast(0)
        val safeLimit = limit.coerceIn(1, 500)

        val pagedList = if (safeOffset < totalCount) {
            mediaList.subList(safeOffset, (safeOffset + safeLimit).coerceAtMost(totalCount))
        } else {
            emptyList()
        }

        val jsonArray = JSONArray()
        pagedList.forEach { jsonArray.put(it) }

        val response = JSONObject()
        response.put("items", jsonArray)
        response.put("total", totalCount)
        response.put("offset", safeOffset)
        response.put("limit", safeLimit)
        response.put("hasMore", (safeOffset + pagedList.size) < totalCount)

        return response.toString()
    }

    private fun fetchFromUri(
        uri: Uri,
        type: String,
        albumFilter: String,
        outputList: MutableList<JSONObject>
    ) {
        val projection = arrayOf(
            MediaStore.MediaColumns._ID,
            MediaStore.MediaColumns.DISPLAY_NAME,
            MediaStore.MediaColumns.SIZE,
            MediaStore.MediaColumns.DATE_ADDED,
            MediaStore.MediaColumns.MIME_TYPE,
            MediaStore.MediaColumns.WIDTH,
            MediaStore.MediaColumns.HEIGHT,
            MediaStore.MediaColumns.BUCKET_DISPLAY_NAME
        )

        val selection = if (albumFilter != "all" && albumFilter != "Videos") {
            "${MediaStore.MediaColumns.BUCKET_DISPLAY_NAME} = ?"
        } else null

        val selectionArgs = if (selection != null) arrayOf(albumFilter) else null
        val sortOrder = "${MediaStore.MediaColumns.DATE_ADDED} DESC"

        try {
            context.contentResolver.query(uri, projection, selection, selectionArgs, sortOrder)?.use { cursor ->
                val idCol = cursor.getColumnIndexOrThrow(MediaStore.MediaColumns._ID)
                val nameCol = cursor.getColumnIndexOrThrow(MediaStore.MediaColumns.DISPLAY_NAME)
                val sizeCol = cursor.getColumnIndexOrThrow(MediaStore.MediaColumns.SIZE)
                val dateCol = cursor.getColumnIndexOrThrow(MediaStore.MediaColumns.DATE_ADDED)
                val mimeCol = cursor.getColumnIndexOrThrow(MediaStore.MediaColumns.MIME_TYPE)
                val wCol = cursor.getColumnIndexOrThrow(MediaStore.MediaColumns.WIDTH)
                val hCol = cursor.getColumnIndexOrThrow(MediaStore.MediaColumns.HEIGHT)
                val bucketCol = cursor.getColumnIndexOrThrow(MediaStore.MediaColumns.BUCKET_DISPLAY_NAME)

                while (cursor.moveToNext()) {
                    val id = cursor.getLong(idCol)
                    val name = cursor.getString(nameCol) ?: "Media_$id"
                    val sizeBytes = cursor.getLong(sizeCol)
                    val dateSec = cursor.getLong(dateCol)
                    val mime = cursor.getString(mimeCol) ?: if (type == "video") "video/mp4" else "image/jpeg"
                    val width = cursor.getInt(wCol)
                    val height = cursor.getInt(hCol)
                    val bucket = cursor.getString(bucketCol) ?: "Default"

                    val date = Date(dateSec * 1000)
                    val dateFormatted = dateFormat.format(date)
                    val groupTitle = formatGroupTitle(date)

                    val item = JSONObject()
                    item.put("id", "$type-$id")
                    item.put("rawId", id)
                    item.put("filename", name)
                    item.put("type", type)
                    item.put("mimeType", mime)
                    item.put("sizeBytes", sizeBytes)
                    item.put("sizeFormatted", formatBytes(sizeBytes))
                    item.put("dimensions", if (width > 0 && height > 0) "${width}x${height}" else "")
                    item.put("dateFormatted", dateFormatted)
                    item.put("dateGroupTitle", groupTitle)
                    item.put("dateTimestamp", dateSec)
                    item.put("album", bucket)

                    outputList.add(item)
                }
            }
        } catch (e: Exception) {
            e.printStackTrace()
        }
    }

    fun getMediaSize(mediaIdStr: String): Long {
        val parts = mediaIdStr.split("-")
        if (parts.size < 2) return -1L
        val type = parts[0]
        val id = parts[1].toLongOrNull() ?: return -1L

        val contentUri = if (type == "video") {
            ContentUris.withAppendedId(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, id)
        } else {
            ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id)
        }

        return try {
            context.contentResolver.openAssetFileDescriptor(contentUri, "r")?.use { afd ->
                afd.length
            } ?: -1L
        } catch (e: Exception) {
            -1L
        }
    }

    fun getThumbnailBytes(mediaIdStr: String): ByteArray? {
        val parts = mediaIdStr.split("-")
        if (parts.size < 2) return null
        val type = parts[0]
        val id = parts[1].toLongOrNull() ?: return null

        val contentUri = if (type == "video") {
            ContentUris.withAppendedId(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, id)
        } else {
            ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id)
        }

        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val bitmap = context.contentResolver.loadThumbnail(contentUri, Size(300, 300), null)
                val stream = ByteArrayOutputStream()
                bitmap.compress(Bitmap.CompressFormat.JPEG, 80, stream)
                stream.toByteArray()
            } else {
                null
            }
        } catch (e: Exception) {
            null
        }
    }

    fun openInputStream(mediaIdStr: String): InputStream? {
        val parts = mediaIdStr.split("-")
        if (parts.size < 2) return null
        val type = parts[0]
        val id = parts[1].toLongOrNull() ?: return null

        val contentUri = if (type == "video") {
            ContentUris.withAppendedId(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, id)
        } else {
            ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id)
        }

        return try {
            context.contentResolver.openInputStream(contentUri)
        } catch (e: Exception) {
            null
        }
    }

    private fun formatGroupTitle(date: Date): String {
        val cal = Calendar.getInstance()
        val today = Calendar.getInstance()

        cal.time = date
        return if (cal.get(Calendar.YEAR) == today.get(Calendar.YEAR) &&
            cal.get(Calendar.DAY_OF_YEAR) == today.get(Calendar.DAY_OF_YEAR)) {
            "Today - " + dateFormat.format(date)
        } else {
            dateFormat.format(date)
        }
    }

    private fun formatBytes(bytes: Long): String {
        if (bytes <= 0) return "0 B"
        val units = arrayOf("B", "KB", "MB", "GB")
        val digitGroups = (Math.log10(bytes.toDouble()) / Math.log10(1024.0)).toInt()
        return String.format(Locale.US, "%.1f %s", bytes / Math.pow(1024.0, digitGroups.toDouble()), units[digitGroups])
    }
}
