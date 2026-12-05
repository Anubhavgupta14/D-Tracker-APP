# Applied to the app by this module (consumerProguardFiles in build.gradle).
#
# ONNX Runtime's native code finds its Java classes and fields by name over JNI
# (e.g. ai.onnxruntime.TensorInfo when it returns a model's output). If R8 renames or
# strips them in a release build, the lookup returns null and Android aborts the app:
#   "JNI DETECTED ERROR IN APPLICATION: java_class == null ... OrtSession.run"
-keep class ai.onnxruntime.** { *; }
-keepclassmembers class ai.onnxruntime.** { *; }
-dontwarn ai.onnxruntime.**

# This module's own classes (Expo finds the module by name).
-keep class expo.modules.jarviswake.** { *; }
