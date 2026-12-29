# Keep the names, so that an error report is easy to read, and all of our own code: the screens call it by name.
-dontobfuscate
-keep class com.roshangernalstore.khata.** { *; }
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod
