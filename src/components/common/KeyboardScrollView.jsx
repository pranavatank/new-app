import React, { forwardRef, useCallback, useRef } from 'react';
import { Keyboard, Platform, ScrollView, TextInput } from 'react-native';

const keyboardClearance = 12;

const KeyboardScrollView = forwardRef(function KeyboardScrollView({
  onFocus, onKeyboardDidShow, onLayout, onScroll, scrollEventThrottle = 16, ...props
}, ref) {
  const scroll = useRef(null);
  const offset = useRef(0);
  const frame = useRef(null);

  const setRef = useCallback(node => {
    if (!node && frame.current != null) globalThis.cancelAnimationFrame(frame.current);
    scroll.current = node;
    if (typeof ref === 'function') ref(node);
    else if (ref) ref.current = node;
  }, [ref]);

  const revealInput = () => {
    if (Platform.OS === 'web') return;
    if (frame.current != null) globalThis.cancelAnimationFrame(frame.current);
    frame.current = globalThis.requestAnimationFrame(() => {
      frame.current = null;
      const view = scroll.current;
      const input = TextInput.State.currentlyFocusedInput();
      const keyboard = Keyboard.metrics();
      const content = view?.getInnerViewRef();
      const viewport = view?.getNativeScrollRef();
      if (!keyboard?.height || !input || !content || !viewport) return;

      input.measureLayout(content, (_x, y, _width, height) => {
        viewport.measureInWindow((_left, top, _viewWidth, viewHeight) => {
          if (scroll.current !== view || input !== TextInput.State.currentlyFocusedInput()) return;
          const visibleHeight = Math.min(viewHeight, keyboard.screenY - top);
          if (visibleHeight <= 0) return;
          const lastOffset = Math.max(0, y - keyboardClearance);
          const firstOffset = Math.min(lastOffset, Math.max(0, y + height + keyboardClearance - visibleHeight));
          const next = Math.min(lastOffset, Math.max(firstOffset, offset.current));
          if (Math.abs(next - offset.current) > 1) view.scrollTo({ y: next, animated: true });
        });
      }, () => {});
    });
  };

  return (
    <ScrollView ref={setRef} {...props} scrollEventThrottle={scrollEventThrottle}
      onFocus={event => { onFocus?.(event); revealInput(); }}
      onKeyboardDidShow={event => { onKeyboardDidShow?.(event); revealInput(); }}
      onLayout={event => { onLayout?.(event); revealInput(); }}
      onScroll={event => { offset.current = event.nativeEvent.contentOffset.y; onScroll?.(event); }} />
  );
});

export default KeyboardScrollView;
