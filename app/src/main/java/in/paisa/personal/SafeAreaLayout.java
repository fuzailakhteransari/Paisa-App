package in.paisa.personal;

import android.content.Context;
import android.graphics.Insets;
import android.os.Build;
import android.view.WindowInsets;
import android.widget.FrameLayout;

/** Insets change the WebView's actual bounds, rather than its internal padding. */
public final class SafeAreaLayout extends FrameLayout {
 public SafeAreaLayout(Context context){
  super(context);
  if(Build.VERSION.SDK_INT>=30){
   setOnApplyWindowInsetsListener((view,insets)->{
    int handled=WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout()|WindowInsets.Type.ime();
    Insets safe=insets.getInsets(handled);
    if(getPaddingLeft()!=safe.left||getPaddingTop()!=safe.top||getPaddingRight()!=safe.right||getPaddingBottom()!=safe.bottom)
     setPadding(safe.left,safe.top,safe.right,safe.bottom);
    // Forward updates with handled areas zeroed: WebView must not add them twice,
    // and must still receive the keyboard-hidden update to clear old viewport space.
    return new WindowInsets.Builder(insets).setInsets(handled,Insets.NONE).build();
   });
  }else{
   // Older windows retain the platform's fitted content area and adjustResize.
   setFitsSystemWindows(true);
  }
 }
}
