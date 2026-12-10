import { afterEach, describe, expect, it, vi } from 'vitest';
import { isEditableElement } from '../useGlobalShortcuts';

describe('isEditableElement', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('blocks shortcuts on INPUT, TEXTAREA, SELECT, and contentEditable elements', () => {
    class FakeHTMLElement {
      tagName: string;
      isContentEditable: boolean;
      constructor(tagName: string, isContentEditable = false) {
        this.tagName = tagName;
        this.isContentEditable = isContentEditable;
      }
    }
    vi.stubGlobal('HTMLElement', FakeHTMLElement);

    expect(isEditableElement(null)).toBe(false);
    expect(isEditableElement(new FakeHTMLElement('INPUT') as unknown as EventTarget)).toBe(true);
    expect(isEditableElement(new FakeHTMLElement('TEXTAREA') as unknown as EventTarget)).toBe(true);
    expect(isEditableElement(new FakeHTMLElement('SELECT') as unknown as EventTarget)).toBe(true);
    expect(isEditableElement(new FakeHTMLElement('DIV', true) as unknown as EventTarget)).toBe(true);
    expect(isEditableElement(new FakeHTMLElement('DIV', false) as unknown as EventTarget)).toBe(false);
  });
});
