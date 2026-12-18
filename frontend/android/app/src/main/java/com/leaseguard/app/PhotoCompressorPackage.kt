package com.leaseguard.app

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ColorSpace
import android.graphics.ImageDecoder
import android.graphics.Matrix
import android.net.Uri
import android.os.Build
import androidx.annotation.RequiresApi
import androidx.exifinterface.media.ExifInterface
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager
import java.io.File
import java.io.IOException
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

class PhotoCompressorPackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
    listOf(PhotoCompressorModule(reactContext))

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
    emptyList()
}

internal class PhotoCompressorModule(private val context: ReactApplicationContext) :
  ReactContextBaseJavaModule(context) {
  override fun getName() = "LeaseGuardPhotoCompressor"

  @ReactMethod
  fun compress(
    uriString: String,
    maxSide: Int,
    quality: Double,
    maxSourceBytes: Double,
    maxSourcePixels: Double,
    promise: Promise,
  ) {
    try {
      val uri = Uri.parse(uriString)
      require(uri.scheme == "file" || uri.scheme == "content") { "Choose a local photo." }
      val length = context.contentResolver.openFileDescriptor(uri, "r")?.use { it.statSize }
      require(length != null && length > 0L && length <= maxSourceBytes) {
        "Choose a readable photo up to 32 MB."
      }
      val bitmap = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
        decodePhoto(uri, maxSide, maxSourcePixels)
      } else {
        decodeLegacyPhoto(uri, maxSide, maxSourcePixels)
      }
      try {
        val output = File.createTempFile("leaseguard-photo-", ".jpg", context.cacheDir)
        try {
          val encoded = output.outputStream().use {
            bitmap.compress(Bitmap.CompressFormat.JPEG, (quality * 100).roundToInt(), it)
          }
          if (!encoded || output.length() == 0L) throw IOException("Unable to save this photo as JPEG.")
          promise.resolve(Arguments.createMap().apply {
            putString("uri", Uri.fromFile(output).toString())
            putInt("width", bitmap.width)
            putInt("height", bitmap.height)
            putDouble("fileSize", output.length().toDouble())
          })
        } catch (error: Exception) {
          output.delete()
          throw error
        }
      } finally {
        bitmap.recycle()
      }
    } catch (error: IllegalArgumentException) {
      promise.reject("photo_invalid", error.message, error)
    } catch (error: Exception) {
      promise.reject("photo_decode", "Unable to prepare this photo. Choose a valid JPEG, PNG or supported HEIC photo.", error)
    }
  }

  @RequiresApi(Build.VERSION_CODES.P)
  private fun decodePhoto(uri: Uri, maxSide: Int, maxSourcePixels: Double): Bitmap {
    // ImageDecoder applies the encoded orientation while decoding at target size.
    val source = ImageDecoder.createSource(context.contentResolver, uri)
    val bitmap = ImageDecoder.decodeBitmap(source) { decoder, info, _ ->
      require(info.mimeType in setOf("image/jpeg", "image/png", "image/heic", "image/heif")) {
        "Choose a JPEG, PNG or supported HEIC/HEIF photo."
      }
      val (width, height) = info.size.width to info.size.height
      checkDimensions(width, height, maxSourcePixels)
      val scale = scaleToFit(width, height, maxSide)
      decoder.setTargetSize(scaled(width, scale), scaled(height, scale))
      decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
      decoder.setTargetColorSpace(ColorSpace.get(ColorSpace.Named.SRGB))
    }
    return onWhite(bitmap)
  }

  private fun decodeLegacyPhoto(uri: Uri, maxSide: Int, maxSourcePixels: Double): Bitmap {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    context.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
    require(bounds.outMimeType in setOf("image/jpeg", "image/png")) {
      "Choose a JPEG or PNG photo. HEIC/HEIF requires a compatible device."
    }
    checkDimensions(bounds.outWidth, bounds.outHeight, maxSourcePixels)
    val orientation = context.contentResolver.openInputStream(uri)?.use {
      ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)
    }
    var sampleSize = 1
    while (max(bounds.outWidth, bounds.outHeight) / (sampleSize * 2) >= maxSide) {
      sampleSize *= 2
    }
    val options = BitmapFactory.Options().apply { inSampleSize = sampleSize }
    val bitmap = context.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, options) }
      ?: throw IOException("Unable to decode photo.")
    val scale = scaleToFit(bitmap.width, bitmap.height, maxSide)
    val transform = Matrix().apply {
      setScale(scaled(bitmap.width, scale).toFloat() / bitmap.width,
               scaled(bitmap.height, scale).toFloat() / bitmap.height)
      when (orientation) {
        ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> postScale(-1f, 1f)
        ExifInterface.ORIENTATION_ROTATE_180 -> postRotate(180f)
        ExifInterface.ORIENTATION_FLIP_VERTICAL -> postScale(1f, -1f)
        ExifInterface.ORIENTATION_TRANSPOSE -> { postRotate(90f); postScale(-1f, 1f) }
        ExifInterface.ORIENTATION_ROTATE_90 -> postRotate(90f)
        ExifInterface.ORIENTATION_TRANSVERSE -> { postRotate(-90f); postScale(-1f, 1f) }
        ExifInterface.ORIENTATION_ROTATE_270 -> postRotate(-90f)
      }
    }
    val upright = Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, bitmap.height, transform, true)
    if (upright !== bitmap) bitmap.recycle()
    return onWhite(upright)
  }

  private fun onWhite(bitmap: Bitmap): Bitmap {
    if (!bitmap.hasAlpha()) return bitmap
    val opaque = Bitmap.createBitmap(bitmap.width, bitmap.height, Bitmap.Config.ARGB_8888)
    Canvas(opaque).apply {
      drawColor(Color.WHITE)
      drawBitmap(bitmap, 0f, 0f, null)
    }
    bitmap.recycle()
    return opaque
  }

  private fun checkDimensions(width: Int, height: Int, maxPixels: Double) {
    require(width > 0 && height > 0 && width.toDouble() * height <= maxPixels) {
      "Choose a valid photo no larger than 64 megapixels."
    }
  }

  private fun scaleToFit(width: Int, height: Int, maxSide: Int) =
    min(1f, maxSide.toFloat() / max(width, height))

  private fun scaled(side: Int, scale: Float) = (side * scale).roundToInt().coerceAtLeast(1)
}
