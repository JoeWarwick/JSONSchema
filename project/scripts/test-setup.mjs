import { JSDOM } from 'jsdom';
import * as nodeTest from 'node:test';
import React from 'react';

const dom = new JSDOM('<!doctype html><html><body></body></html>', {
  url: 'http://localhost/',
  pretendToBeVisual: true,
});

const window = dom.window;
const globals = {
  window,
  document: window.document,
  navigator: window.navigator,
  localStorage: window.localStorage,
  sessionStorage: window.sessionStorage,
  Node: window.Node,
  NodeFilter: window.NodeFilter,
  Element: window.Element,
  HTMLElement: window.HTMLElement,
  Document: window.Document,
  DocumentFragment: window.DocumentFragment,
  Storage: window.Storage,
  Event: window.Event,
  CustomEvent: window.CustomEvent,
  MouseEvent: window.MouseEvent,
  KeyboardEvent: window.KeyboardEvent,
  InputEvent: window.InputEvent,
  FocusEvent: window.FocusEvent,
  MutationObserver: window.MutationObserver,
  DOMException: window.DOMException,
  Text: window.Text,
  Range: window.Range,
  Selection: window.Selection,
  HTMLInputElement: window.HTMLInputElement,
  HTMLTextAreaElement: window.HTMLTextAreaElement,
  HTMLSelectElement: window.HTMLSelectElement,
  HTMLButtonElement: window.HTMLButtonElement,
  HTMLAnchorElement: window.HTMLAnchorElement,
  HTMLFormElement: window.HTMLFormElement,
  HTMLFieldSetElement: window.HTMLFieldSetElement,
  SVGElement: window.SVGElement,
  Blob: window.Blob,
  File: window.File,
  FileList: window.FileList,
  FileReader: window.FileReader,
  FormData: window.FormData,
  DOMParser: window.DOMParser,
  XMLSerializer: window.XMLSerializer,
  getComputedStyle: window.getComputedStyle.bind(window),
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  IS_REACT_ACT_ENVIRONMENT: true,
  React,
  ResizeObserver: class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
};
for (const [name, value] of Object.entries(globals)) {
  Object.defineProperty(globalThis, name, {
    configurable: true,
    writable: true,
    value,
  });
}
window.ResizeObserver = globalThis.ResizeObserver;

if (typeof window.PointerEvent === 'undefined') {
  window.PointerEvent = class PointerEventPolyfill extends window.MouseEvent {
    pointerId = 1;
    pointerType = 'mouse';
  };
}
globalThis.PointerEvent = window.PointerEvent;

for (const name of [
  'describe', 'it', 'test', 'before', 'after', 'beforeEach', 'afterEach',
]) {
  globalThis[name] = nodeTest[name];
}
globalThis.beforeAll = nodeTest.before;
globalThis.afterAll = nodeTest.after;
