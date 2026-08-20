package com.wifigallery.server

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.wifi.WifiManager
import android.os.BatteryManager
import android.os.Build
import android.os.Environment
import android.os.IBinder
import android.os.PowerManager
import android.os.StatFs
import androidx.core.app.NotificationCompat
import com.sun.net.httpserver.HttpExchange
import com.sun.net.httpserver.HttpHandler
import com.sun.net.httpserver.HttpServer
import org.json.JSONObject
import java.io.InputStream
import java.io.OutputStream
import java.net.InetSocketAddress
import java.security.SecureRandom
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

class GalleryServerService : Service() {

    private var server: HttpServer? = null
    private lateinit var mediaStoreManager: MediaStoreManager
    private var wakeLock: PowerManager.WakeLock? = null
    private var wifiLock: WifiManager.WifiLock? = null

    companion object {
        const val PORT = 8080
        const val CHANNEL_ID = "wifi_gallery_server_channel"
        const val NOTIFICATION_ID = 1001
        var isRunning = false
        var activePin: String = "123456"

        // Auth & Rate-Limiting Stores
        val validSessionTokens = ConcurrentHashMap.newKeySet<String>()
        val failedAttemptsByIp = ConcurrentHashMap<String, Int>()
        val lockoutUntilByIp = ConcurrentHashMap<String, Long>()
        const val MAX_FAILED_ATTEMPTS = 5
        const val LOCKOUT_DURATION_MS = 5 * 60 * 1000L // 5 minutes
    }

    override fun onCreate() {
        super.onCreate()
        mediaStoreManager = MediaStoreManager(this)
        generateNewPin()
        createNotificationChannel()
        acquireLocks()
    }

    private fun generateNewPin() {
        val random = SecureRandom()
        val pinInt = 100000 + random.nextInt(900000)
        activePin = pinInt.toString()
        validSessionTokens.clear()
        failedAttemptsByIp.clear()
        lockoutUntilByIp.clear()
    }

    private fun acquireLocks() {
        try {
            val powerManager = getSystemService(Context.POWER_SERVICE) as PowerManager
            wakeLock = powerManager.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "WifiGallery::WakeLock").apply {
                acquire(12 * 60 * 60 * 1000L) // 12 hours max
            }

            val wifiManager = applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager
            wifiLock = wifiManager.createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "WifiGallery::WifiLock").apply {
                acquire()
            }
        } catch (e: Exception) {
            e.printStackTrace()
        }
    }

    private fun releaseLocks() {
        try {
            wakeLock?.let { if (it.isHeld) it.release() }
            wifiLock?.let { if (it.isHeld) it.release() }
        } catch (e: Exception) {
            e.printStackTrace()
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val ipAddress = NetworkUtils.getWifiIpAddress(this) ?: "127.0.0.1"
        val serverUrl = "http://$ipAddress:$PORT"

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                NOTIFICATION_ID,
                buildNotification(serverUrl),
                ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
            )
        } else {
            startForeground(NOTIFICATION_ID, buildNotification(serverUrl))
        }

        startHttpServer()
        isRunning = true

        return START_STICKY
    }

    private fun startHttpServer() {
        try {
            server = HttpServer.create(InetSocketAddress(PORT), 0).apply {
                executor = Executors.newFixedThreadPool(16)

                // Static Web Assets
                createContext("/", StaticAssetHandler(this@GalleryServerService))

                // Auth Endpoint
                createContext("/api/auth/login", AuthLoginHandler())

                // Protected REST APIs
                createContext("/api/device-info", ProtectedHandler(DeviceInfoHandler(this@GalleryServerService)))
                createContext("/api/albums", ProtectedHandler(AlbumsHandler(mediaStoreManager)))
                createContext("/api/media", ProtectedHandler(MediaListHandler(mediaStoreManager)))
                createContext("/api/thumbnail", ProtectedHandler(ThumbnailHandler(mediaStoreManager)))
                createContext("/api/file", ProtectedHandler(FileStreamHandler(mediaStoreManager)))

                start()
            }
        } catch (e: Exception) {
            e.printStackTrace()
        }
    }

    private fun stopHttpServer() {
        server?.stop(0)
        server = null
        isRunning = false
    }

    override fun onDestroy() {
        stopHttpServer()
        releaseLocks()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "Wi-Fi Gallery Server",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Active Wi-Fi Gallery connection notification"
            }
            val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            manager.createNotificationChannel(channel)
        }
    }

    private fun buildNotification(url: String): Notification {
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("Wi-Fi Gallery Active (PIN: ${activePin.chunked(3).joinToString(" ")})")
            .setContentText("Open $url on laptop")
            .setSmallIcon(android.R.drawable.ic_menu_gallery)
            .setOngoing(true)
            .build()
    }

    // =========================================================================
    // Auth & Rate-Limiting Decorator
    // =========================================================================

    class ProtectedHandler(private val next: HttpHandler) : HttpHandler {
        override fun handle(exchange: HttpExchange) {
            val authHeader = exchange.requestHeaders.getFirst("Authorization") ?: ""
            val queryToken = extractQueryParam(exchange.requestURI.query, "token")
            val token = if (authHeader.startsWith("Bearer ")) authHeader.substring(7).trim() else queryToken

            if (token == null || !validSessionTokens.contains(token)) {
                val error = JSONObject().put("error", "Unauthorized: Valid PIN session required").toString()
                sendJson(exchange, error, 401)
                return
            }

            next.handle(exchange)
        }
    }

    class AuthLoginHandler : HttpHandler {
        override fun handle(exchange: HttpExchange) {
            val clientIp = exchange.remoteAddress.address.hostAddress ?: "unknown"

            // Check Rate-Limit Lockout
            val lockoutUntil = lockoutUntilByIp[clientIp] ?: 0L
            val now = System.currentTimeMillis()
            if (now < lockoutUntil) {
                val remainingSec = ((lockoutUntil - now) / 1000).toInt()
                val err = JSONObject()
                    .put("error", "Too many failed attempts. Locked out for $remainingSec seconds.")
                    .put("locked", true)
                    .toString()
                sendJson(exchange, err, 429)
                return
            }

            var inputPin = ""
            if (exchange.requestMethod.equals("POST", ignoreCase = true)) {
                val body = exchange.requestBody.bufferedReader().readText()
                try {
                    val json = JSONObject(body)
                    inputPin = json.optString("pin", "").trim()
                } catch (e: Exception) {
                    inputPin = ""
                }
            } else {
                inputPin = extractQueryParam(exchange.requestURI.query, "pin") ?: ""
            }

            if (inputPin.isNotEmpty() && inputPin == activePin) {
                // Success: reset rate limit & issue token
                failedAttemptsByIp.remove(clientIp)
                val token = UUID.randomUUID().toString()
                validSessionTokens.add(token)

                val resp = JSONObject()
                    .put("authenticated", true)
                    .put("token", token)
                    .toString()
                sendJson(exchange, resp, 200)
            } else {
                // Failed attempt
                val attempts = (failedAttemptsByIp[clientIp] ?: 0) + 1
                failedAttemptsByIp[clientIp] = attempts

                if (attempts >= MAX_FAILED_ATTEMPTS) {
                    lockoutUntilByIp[clientIp] = now + LOCKOUT_DURATION_MS
                    val err = JSONObject()
                        .put("error", "Too many failed PIN attempts. Locked out for 5 minutes.")
                        .put("locked", true)
                        .toString()
                    sendJson(exchange, err, 429)
                } else {
                    val remaining = MAX_FAILED_ATTEMPTS - attempts
                    val err = JSONObject()
                        .put("error", "Incorrect PIN. $remaining attempts remaining.")
                        .put("authenticated", false)
                        .toString()
                    sendJson(exchange, err, 401)
                }
            }
        }
    }

    // =========================================================================
    // Handlers
    // =========================================================================

    class StaticAssetHandler(private val context: Context) : HttpHandler {
        override fun handle(exchange: HttpExchange) {
            var path = exchange.requestURI.path
            if (path == "/" || path.isEmpty()) path = "/index.html"

            val assetPath = "web" + path
            try {
                context.assets.open(assetPath).use { input ->
                    val mime = getMimeType(path)
                    exchange.responseHeaders.set("Content-Type", mime)
                    exchange.sendResponseHeaders(200, input.available().toLong())
                    copyStream(input, exchange.responseBody, 262144)
                }
            } catch (e: Exception) {
                val errorMsg = "404 File Not Found: $path".toByteArray()
                exchange.sendResponseHeaders(404, errorMsg.size.toLong())
                exchange.responseBody.write(errorMsg)
            } finally {
                exchange.responseBody.close()
            }
        }

        private fun getMimeType(path: String): String {
            return when {
                path.endsWith(".html") -> "text/html; charset=UTF-8"
                path.endsWith(".css") -> "text/css; charset=UTF-8"
                path.endsWith(".js") -> "application/javascript; charset=UTF-8"
                path.endsWith(".json") -> "application/json"
                path.endsWith(".png") -> "image/png"
                path.endsWith(".jpg") || path.endsWith(".jpeg") -> "image/jpeg"
                path.endsWith(".svg") -> "image/svg+xml"
                else -> "application/octet-stream"
            }
        }
    }

    class DeviceInfoHandler(private val context: Context) : HttpHandler {
        override fun handle(exchange: HttpExchange) {
            val bm = context.getSystemService(Context.BATTERY_SERVICE) as BatteryManager
            val batteryPct = bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)

            val stat = StatFs(Environment.getDataDirectory().path)
            val totalBytes = stat.blockCountLong * stat.blockSizeLong
            val availableBytes = stat.availableBlocksLong * stat.blockSizeLong
            val usedBytes = totalBytes - availableBytes

            val json = JSONObject().apply {
                put("model", "${Build.MANUFACTURER.replaceFirstChar { it.uppercase() }} ${Build.MODEL}")
                put("batteryPercent", batteryPct)
                put("storageTotalGB", String.format("%.1f", totalBytes / 1024.0 / 1024.0 / 1024.0).toDouble())
                put("storageUsedGB", String.format("%.1f", usedBytes / 1024.0 / 1024.0 / 1024.0).toDouble())
            }

            sendJson(exchange, json.toString())
        }
    }

    class AlbumsHandler(private val mediaStore: MediaStoreManager) : HttpHandler {
        override fun handle(exchange: HttpExchange) {
            val json = mediaStore.getAlbums()
            sendJson(exchange, json)
        }
    }

    class MediaListHandler(private val mediaStore: MediaStoreManager) : HttpHandler {
        override fun handle(exchange: HttpExchange) {
            val query = exchange.requestURI.query ?: ""
            val album = extractQueryParam(query, "album") ?: "all"
            val limit = extractQueryParam(query, "limit")?.toIntOrNull() ?: 100
            val offset = extractQueryParam(query, "offset")?.toIntOrNull() ?: 0

            val json = mediaStore.getMediaList(album, limit, offset)
            sendJson(exchange, json)
        }
    }

    class ThumbnailHandler(private val mediaStore: MediaStoreManager) : HttpHandler {
        override fun handle(exchange: HttpExchange) {
            val query = exchange.requestURI.query ?: ""
            val id = extractQueryParam(query, "id") ?: ""

            val bytes = mediaStore.getThumbnailBytes(id)
            if (bytes != null) {
                exchange.responseHeaders.set("Content-Type", "image/jpeg")
                exchange.responseHeaders.set("Cache-Control", "public, max-age=86400")
                exchange.sendResponseHeaders(200, bytes.size.toLong())
                exchange.responseBody.write(bytes)
            } else {
                exchange.sendResponseHeaders(404, 0)
            }
            exchange.responseBody.close()
        }
    }

    class FileStreamHandler(private val mediaStore: MediaStoreManager) : HttpHandler {
        override fun handle(exchange: HttpExchange) {
            val query = exchange.requestURI.query ?: ""
            val id = extractQueryParam(query, "id") ?: ""

            val isVideo = id.startsWith("video-")
            val mimeType = if (isVideo) "video/mp4" else "image/jpeg"
            val totalLength = mediaStore.getMediaSize(id)

            val rangeHeader = exchange.requestHeaders.getFirst("Range")
            val stream = mediaStore.openInputStream(id)

            if (stream == null) {
                exchange.sendResponseHeaders(404, 0)
                exchange.responseBody.close()
                return
            }

            try {
                exchange.responseHeaders.set("Content-Type", mimeType)
                exchange.responseHeaders.set("Accept-Ranges", "bytes")

                if (rangeHeader != null && rangeHeader.startsWith("bytes=") && totalLength > 0) {
                    // HTTP 206 Partial Content (Range Request for Video Scrubbing)
                    val rangeSpec = rangeHeader.substring(6).trim()
                    val parts = rangeSpec.split("-")
                    var start = parts[0].toLongOrNull() ?: 0L
                    var end = if (parts.size > 1 && parts[1].isNotEmpty()) parts[1].toLongOrNull() ?: (totalLength - 1) else (totalLength - 1)

                    if (start >= totalLength) {
                        exchange.responseHeaders.set("Content-Range", "bytes */$totalLength")
                        exchange.sendResponseHeaders(416, 0)
                        return
                    }
                    if (end >= totalLength) end = totalLength - 1
                    val contentLength = end - start + 1

                    exchange.responseHeaders.set("Content-Range", "bytes $start-$end/$totalLength")
                    exchange.sendResponseHeaders(206, contentLength)

                    // Skip to start position and stream exact chunk
                    if (start > 0) {
                        var skipped = 0L
                        while (skipped < start) {
                            val s = stream.skip(start - skipped)
                            if (s <= 0) break
                            skipped += s
                        }
                    }

                    copyRangeStream(stream, exchange.responseBody, contentLength, 262144)
                } else {
                    // Standard 200 OK Transfer
                    if (totalLength > 0) {
                        exchange.sendResponseHeaders(200, totalLength)
                    } else {
                        exchange.sendResponseHeaders(200, 0) // Chunked
                    }
                    copyStream(stream, exchange.responseBody, 262144)
                }
            } finally {
                stream.close()
                exchange.responseBody.close()
            }
        }
    }
}

fun extractQueryParam(query: String?, key: String): String? {
    if (query.isNullOrEmpty()) return null
    return query.split("&")
        .map { it.split("=") }
        .firstOrNull { it[0] == key && it.size > 1 }
        ?.get(1)
}

fun sendJson(exchange: HttpExchange, jsonStr: String, statusCode: Int = 200) {
    val bytes = jsonStr.toByteArray(Charsets.UTF_8)
    exchange.responseHeaders.set("Content-Type", "application/json; charset=UTF-8")
    exchange.sendResponseHeaders(statusCode, bytes.size.toLong())
    exchange.responseBody.write(bytes)
    exchange.responseBody.close()
}

fun copyStream(input: InputStream, output: OutputStream, bufferSize: Int = 262144) {
    val buffer = ByteArray(bufferSize)
    var read: Int
    while (input.read(buffer).also { read = it } != -1) {
        output.write(buffer, 0, read)
    }
}

fun copyRangeStream(input: InputStream, output: OutputStream, length: Long, bufferSize: Int = 262144) {
    val buffer = ByteArray(bufferSize)
    var remaining = length
    while (remaining > 0) {
        val toRead = remaining.coerceAtMost(buffer.size.toLong()).toInt()
        val read = input.read(buffer, 0, toRead)
        if (read == -1) break
        output.write(buffer, 0, read)
        remaining -= read
    }
}
