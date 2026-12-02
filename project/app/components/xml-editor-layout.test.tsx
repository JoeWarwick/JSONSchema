import { describe, test } from 'node:test';
import { assertCalledWith, assertDom, assertEqual, each, mockFunction } from '~/test/node-test-helpers';
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { XmlNodeRhsEditor as GraphEditor } from "./xml-rhs-editors";
import { XmlNodeRhsEditor as FormEditor } from "./xml-instance-rhs-editors";
import type { XmlNodeRhsEditorProps } from "./types";
import { AutoFormFields, getFieldLayout } from "./form-field-layout";
import { XmlInstanceForm } from "./xml-instance-form";
import { TooltipProvider } from "./ui/tooltip/tooltip";
import { parseMarkup, serializeMarkup } from "../utils/markup";

each(describe, [
  ["graph", GraphEditor],
  ["form", FormEditor],
] as const)("%s compact editor fields", (_surface, Editor) => {
  each(test, [
    ["element", false],
    ["element", true],
    ["attribute", false],
    ["attribute", true],
  ] as const)("%s fields share rows (read-only: %s)", (kind, readOnly) => {
    const node: NonNullable<XmlNodeRhsEditorProps["node"]> = {
      id: "field",
      position: { x: 0, y: 0 },
      data: {
        xmlNodeKind: kind,
        xmlName: "example",
        xmlElementType: "xs:string",
        xmlAttributeType: "xs:string",
        xmlAttributeUse: "optional",
        xmlWidget: "email",
        ...(readOnly ? { xmlReadOnlySource: "shared.xsd" } : {}),
      },
    };
    const onChange = mockFunction();
    render(<Editor node={node} onChange={onChange} />);
    const prefix = kind === "element" ? "Element" : "Attribute";
    const name = screen.getByLabelText(`${prefix} Name`);
    const type = screen.getByLabelText(`${prefix} Type`);
    assertEqual(name.closest("label")!.parentElement, type.closest("label")!.parentElement, false, false);
    assertDom(name.closest("[data-field-group]"), 'attribute', ["data-field-group", "identity"], false);
    if (kind === "attribute") {
      const use = screen.getByLabelText("Attribute Use");
      const widget = screen.getByLabelText("Attribute Widget");
      assertEqual(use.closest("label")!.parentElement, widget.closest("label")!.parentElement, false, false);
      if (!readOnly) {
        fireEvent.change(use, { target: { value: "required" } });
        assertCalledWith(onChange, [{
          id: "field",
          xmlAttributeUse: "required",
        }], false, -1);
        fireEvent.change(widget, { target: { value: "color" } });
        assertCalledWith(onChange, [{
          id: "field",
          xmlWidget: "color",
        }], false, -1);
      }
    }
    if (readOnly) {
      assertDom(name, 'disabled', undefined, false);
      assertDom(type, 'disabled', undefined, false);
    } else {
      if (kind === "element") {
        const convert = screen.getByRole("button", { name: "Convert to ComplexType" });
        const actions = convert.closest('[data-field-group="actions"]');
        assertEqual(actions, null, false, true);
        assertEqual(screen.getByLabelText("Global Reference").closest('[data-field-group="actions"]'), actions, false, false);
        assertEqual(screen.getByLabelText("Mixed Content").closest('[data-field-group="actions"]'), actions, false, false);
        assertDom(convert, 'style', { whiteSpace: "nowrap" }, false);
        assertDom(convert.parentElement, 'style', { display: "flex", alignItems: "center" }, false);
        assertDom(convert.parentElement, 'style', { flexDirection: "column" }, true);
        fireEvent.click(convert);
        assertCalledWith(onChange, [{ id: "field", xmlConvertToComplexType: true }], false, -1);
      }
      fireEvent.change(name, { target: { value: "renamed" } });
      fireEvent.blur(name);
      assertCalledWith(onChange, [{
        id: "field",
        xmlName: "renamed",
      }], false, -1);
      fireEvent.change(type, { target: { value: "xs:boolean" } });
      assertCalledWith(onChange, [{
        id: "field",
        [kind === "element" ? "xmlElementType" : "xmlAttributeType"]:
          "xs:boolean",
      }], false, -1);
    }
  });
});
describe("generic field layout", () => {
  test("explicit groups override type sizing without reordering fields", () => {
    assertEqual(getFieldLayout("xs:int"), { kind: "short" }, true, false);
    assertEqual(getFieldLayout("xs:string"), { kind: "full" }, true, false);
    assertEqual(getFieldLayout("xs:string", "identity"), {
      kind: "group",
      group: "identity",
    }, true, false);
    const { container } = render(
      <AutoFormFields>
        <div data-layout-group="identity">Name</div>
        <div data-layout-group="identity">Type</div>
        <div data-field-type="xs:int">Count</div>
        <div data-field-type="xs:boolean">Enabled</div>
        <div>Description</div>
        <div data-field-type="xs:int">Last</div>
      </AutoFormFields>
    );
    assertDom(container.querySelector('[data-field-group="identity"]'), 'text-content', "NameType", false);
    assertDom(container.querySelector('[data-field-group="short"]'), 'text-content', "CountEnabled", false);
    assertEqual(container.textContent, "NameTypeCountEnabledDescriptionLast", false, false);
  });

  test("instance integer fields pair automatically and declarative groups preserve edits", () => {
    const schema = parseMarkup(
      `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
            <xs:element name="record"><xs:complexType><xs:sequence>
              <xs:element name="count" type="xs:int"/><xs:element name="limit" type="xs:int"/>
              <xs:element name="name" type="xs:string"/><xs:element name="code" type="xs:string"/>
              <xs:element name="notes" type="xs:string"/>
            </xs:sequence>
            <xs:attribute name="start" type="xs:int" use="required"/>
            <xs:attribute name="end" type="xs:int" use="required"/>
            </xs:complexType></xs:element></xs:schema>`,
      "xml"
    );
    let latest = parseMarkup(
      '<record start="1" end="10"><count>2</count><limit>8</limit><name>A</name><code>B</code><notes>Long text</notes></record>',
      "xml"
    );
    function Editor() {
      const [value, setValue] = React.useState(latest);
      return (
        <TooltipProvider>
          <XmlInstanceForm
            schema={schema}
            rootSchema={schema}
            value={value}
            fieldGroups={{ name: "identity", code: "identity" }}
            autoExpandAll
            onChange={(next) => {
              latest = next;
              setValue(next);
            }}
          />
        </TooltipProvider>
      );
    }
    render(<Editor />);
    const start = screen.getByTestId("xml-attr-record-start");
    const end = screen.getByTestId("xml-attr-record-end");
    assertEqual(start.closest('[data-field-group="short"]'), null, false, true);
    assertEqual(start.closest('[data-field-group="short"]'), end.closest('[data-field-group="short"]'), false, false);
    const count = screen.getByTestId("xml-element-count-input");
    const limit = screen.getByTestId("xml-element-limit-input");
    assertEqual(count.closest('[data-field-group="short"]'), null, false, true);
    assertEqual(count.closest('[data-field-group="short"]'), limit.closest('[data-field-group="short"]'), false, false);
    const name = screen.getByTestId("xml-element-name-input");
    assertEqual(name.closest('[data-field-group="identity"]'), null, false, true);
    assertEqual(name.closest('[data-field-group="identity"]'), screen
        .getByTestId("xml-element-code-input")
        .closest('[data-field-group="identity"]'), false, false);
    assertEqual(screen
        .getByTestId("xml-element-notes-input")
        .closest("[data-field-group]"), null, false, false);
    fireEvent.change(count, { target: { value: "4" } });
    fireEvent.change(name, { target: { value: "Updated" } });
    fireEvent.change(start, { target: { value: "3" } });
    const serialized = serializeMarkup(latest, "xml");
    const doc = new DOMParser().parseFromString(serialized, "application/xml");
    assertEqual(doc.querySelector("parsererror"), null, false, false);
    assertEqual(doc.querySelector("count")?.textContent?.trim(), "4", false, false);
    assertEqual(doc.querySelector("name")?.textContent?.trim(), "Updated", false, false);
    assertEqual(doc.documentElement.getAttribute("start"), "3", false, false);
  });
});
