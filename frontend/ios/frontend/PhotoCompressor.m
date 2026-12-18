#import <ImageIO/ImageIO.h>
#import <React/RCTBridgeModule.h>
#import <UIKit/UIKit.h>

@interface LeaseGuardPhotoCompressor : NSObject <RCTBridgeModule>
@end

@implementation LeaseGuardPhotoCompressor
RCT_EXPORT_MODULE()

+ (BOOL)requiresMainQueueSetup
{
  return NO;
}

RCT_REMAP_METHOD(compress,
                 compressURL:(NSString *)uri
                 maxSide:(nonnull NSNumber *)maxSide
                 quality:(nonnull NSNumber *)quality
                 maxSourceBytes:(nonnull NSNumber *)maxSourceBytes
                 maxSourcePixels:(nonnull NSNumber *)maxSourcePixels
                 resolve:(RCTPromiseResolveBlock)resolve
                 reject:(RCTPromiseRejectBlock)reject)
{
  @autoreleasepool {
    NSURL *sourceURL = [NSURL URLWithString:uri];
    NSNumber *byteCount = nil;
    if (!sourceURL.isFileURL ||
        ![sourceURL getResourceValue:&byteCount forKey:NSURLFileSizeKey error:NULL] ||
        byteCount.unsignedLongLongValue == 0 ||
        byteCount.unsignedLongLongValue > maxSourceBytes.unsignedLongLongValue) {
      reject(@"photo_source", @"Choose a readable photo up to 32 MB.", nil);
      return;
    }

    NSDictionary *readOptions = @{(__bridge NSString *)kCGImageSourceShouldCache: @NO};
    CGImageSourceRef source = CGImageSourceCreateWithURL(
      (__bridge CFURLRef)sourceURL, (__bridge CFDictionaryRef)readOptions);
    if (!source) {
      reject(@"photo_decode", @"This photo could not be decoded. Choose a valid JPEG, PNG or HEIC photo.", nil);
      return;
    }
    NSString *type = (__bridge NSString *)CGImageSourceGetType(source);
    if (![@[@"public.jpeg", @"public.png", @"public.heic", @"public.heif"] containsObject:type ?: @""]) {
      CFRelease(source);
      reject(@"photo_format", @"Choose a JPEG, PNG or supported HEIC/HEIF photo.", nil);
      return;
    }

    size_t index = CGImageSourceGetPrimaryImageIndex(source);
    NSDictionary *properties = CFBridgingRelease(CGImageSourceCopyPropertiesAtIndex(source, index, NULL));
    double width = [properties[(__bridge NSString *)kCGImagePropertyPixelWidth] doubleValue];
    double height = [properties[(__bridge NSString *)kCGImagePropertyPixelHeight] doubleValue];
    if (width <= 0 || height <= 0 || width * height > maxSourcePixels.doubleValue) {
      CFRelease(source);
      reject(@"photo_dimensions", @"Choose a valid photo no larger than 64 megapixels.", nil);
      return;
    }
    NSDictionary *thumbnailOptions = @{
      (__bridge NSString *)kCGImageSourceThumbnailMaxPixelSize: @(MIN(maxSide.doubleValue, MAX(width, height))),
      (__bridge NSString *)kCGImageSourceCreateThumbnailFromImageAlways: @YES,
      (__bridge NSString *)kCGImageSourceCreateThumbnailWithTransform: @YES,
      (__bridge NSString *)kCGImageSourceShouldCacheImmediately: @YES,
    };
    CGImageRef thumbnail = CGImageSourceCreateThumbnailAtIndex(source, index, (__bridge CFDictionaryRef)thumbnailOptions);
    CFRelease(source);
    if (!thumbnail) {
      reject(@"photo_decode", @"This photo could not be decoded. Choose a valid JPEG, PNG or HEIC photo.", nil);
      return;
    }

    UIImage *image = [UIImage imageWithCGImage:thumbnail];
    CGImageAlphaInfo alpha = CGImageGetAlphaInfo(thumbnail);
    CGImageRelease(thumbnail);
    if (alpha != kCGImageAlphaNone && alpha != kCGImageAlphaNoneSkipFirst && alpha != kCGImageAlphaNoneSkipLast) {
      UIGraphicsImageRendererFormat *format = [UIGraphicsImageRendererFormat defaultFormat];
      format.scale = 1;
      format.opaque = YES;
      CGRect bounds = CGRectMake(0, 0, image.size.width, image.size.height);
      UIGraphicsImageRenderer *renderer = [[UIGraphicsImageRenderer alloc] initWithSize:image.size format:format];
      image = [renderer imageWithActions:^(UIGraphicsImageRendererContext *context) {
        [[UIColor whiteColor] setFill];
        [context fillRect:bounds];
        [image drawInRect:bounds];
      }];
    }

    NSData *jpeg = UIImageJPEGRepresentation(image, quality.doubleValue);
    NSString *filename = [NSString stringWithFormat:@"leaseguard-photo-%@.jpg", NSUUID.UUID.UUIDString];
    NSURL *outputURL = [NSURL fileURLWithPath:[NSTemporaryDirectory() stringByAppendingPathComponent:filename]];
    NSError *error = nil;
    if (!jpeg.length || ![jpeg writeToURL:outputURL options:NSDataWritingAtomic error:&error]) {
      reject(@"photo_encode", @"Unable to save this photo as JPEG.", error);
      return;
    }
    resolve(@{
      @"uri": outputURL.absoluteString,
      @"width": @(image.size.width),
      @"height": @(image.size.height),
      @"fileSize": @(jpeg.length),
    });
  }
}
@end
