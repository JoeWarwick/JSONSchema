import { beforeEach, describe, test } from 'node:test';
import { assertDom, assertEqual, assertLength, each, mockFunction } from '~/test/node-test-helpers';
import React from "react";
import fs from "node:fs";
import path from "node:path";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { XmlInstanceForm } from "./xml-instance-form";
import { TooltipProvider } from "./ui/tooltip/tooltip";
import { parseMarkup, serializeMarkup } from "../utils/markup";

const metaSchema = parseMarkup(
  fs.readFileSync(
    path.resolve(process.cwd(), "public/schemas/XMLSchema.xsd"),
    "utf8"
  ),
  "xml"
);

function renderForm(ui: React.ReactElement) {
  return render(<TooltipProvider>{ui}</TooltipProvider>);
}

describe("generic XML form boundary", () => {
  beforeEach(() => window.localStorage.clear());

  each(test, [false, true])(
    "switching choice labels preserves instance namespace prefixes (repeatable: %s)",
    (repeatable) => {
      const schema = parseMarkup(
        `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema"
      targetNamespace="urn:records" elementFormDefault="qualified">
      <xs:element name="record"><xs:complexType><xs:choice ${
        repeatable ? 'maxOccurs="unbounded"' : ""
      }>
        <xs:element name="first" type="xs:string"/><xs:element name="second" type="xs:string"/>
      </xs:choice></xs:complexType></xs:element></xs:schema>`,
        "xml"
      );
      let latest = parseMarkup(
        '<r:record xmlns:r="urn:records"><r:first>value</r:first></r:record>',
        "xml"
      );
      function Editor() {
        const [value, setValue] = React.useState(latest);
        return (
          <XmlInstanceForm
            schema={schema}
            rootSchema={schema}
            value={value}
            autoExpandAll
            onChange={(next) => {
              latest = next;
              setValue(next);
            }}
          />
        );
      }
      renderForm(<Editor />);
      const choice = screen
        .getAllByRole("combobox")
        .find((control) => (control as HTMLSelectElement).value === "first")!;
      fireEvent.change(choice, { target: { value: "second" } });
      const doc = new DOMParser().parseFromString(
        serializeMarkup(latest, "xml"),
        "application/xml"
      );
      assertEqual(doc.querySelector("parsererror"), null, false, false);
      assertLength(doc.getElementsByTagNameNS("urn:records", "second"), 1, false);
      assertLength(doc.getElementsByTagNameNS("*", "first"), 0, false);
    }
  );

  each(test, [false, true])(
    "label choice switches complex content models (repeatable: %s)",
    (repeatable) => {
      const schema = parseMarkup(
        `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
      <xs:element name="record"><xs:complexType><xs:choice ${
        repeatable ? 'maxOccurs="unbounded"' : ""
      }>
        <xs:element name="person" type="PersonType"/>
        <xs:element name="company" type="CompanyType"/>
      </xs:choice></xs:complexType></xs:element>
      <xs:complexType name="PersonType"><xs:sequence>
        <xs:element name="firstName" type="xs:string"/>
      </xs:sequence><xs:attribute name="age" type="xs:int" use="required"/></xs:complexType>
      <xs:complexType name="CompanyType"><xs:sequence>
        <xs:element name="legalName" type="xs:string"/>
      </xs:sequence><xs:attribute name="registration" type="xs:string" use="required"/></xs:complexType>
    </xs:schema>`,
        "xml"
      );
      let latest = parseMarkup(
        '<record><person age="31"><firstName>Alice</firstName></person></record>',
        "xml"
      );
      function Editor() {
        const [value, setValue] = React.useState(latest);
        return (
          <XmlInstanceForm
            schema={schema}
            rootSchema={schema}
            value={value}
            autoExpandAll
            onChange={(next) => {
              latest = next;
              setValue(next);
            }}
          />
        );
      }
      renderForm(<Editor />);
      const choice = () =>
        screen
          .getAllByRole("combobox")
          .find(
            (control) =>
              control.getAttribute("aria-label")?.startsWith("Select ") &&
              Array.from((control as HTMLSelectElement).options).some(
                (option) => option.value === "company"
              )
          )!;
      assertDom(choice(), 'value', "person", false);
      const expandChoice = () => {
        const button = within(choice().parentElement!).queryByRole("button", {
          name: "Expand",
        });
        if (button) fireEvent.click(button);
      };
      expandChoice();
      assertDom(screen.getByTestId("xml-element-firstName-input"), 'value', "Alice", false);
      fireEvent.change(choice(), { target: { value: "company" } });
      assertDom(choice(), 'value', "company", false);
      expandChoice();
      assertDom(screen.queryByTestId("xml-element-firstName-input"), 'in-document', undefined, true);
      const legalName = screen.getByTestId("xml-element-legalName-input");
      const registration = screen.getByTestId("xml-attr-company-registration");
      fireEvent.change(legalName, { target: { value: "Acme" } });
      fireEvent.change(registration, { target: { value: "R123" } });
      const doc = new DOMParser().parseFromString(
        serializeMarkup(latest, "xml"),
        "application/xml"
      );
      assertEqual(doc.querySelector("parsererror"), null, false, false);
      assertEqual(doc.querySelector("person"), null, false, false);
      assertEqual(doc.querySelector("company")?.getAttribute("registration"), "R123", false, false);
      assertEqual(doc.querySelector("legalName")?.textContent?.trim(), "Acme", false, false);
      assertEqual(doc.querySelector("firstName"), null, false, false);
      assertEqual(doc.querySelector("company")?.hasAttribute("age"), false, false, false);
      fireEvent.change(choice(), { target: { value: "person" } });
      expandChoice();
      assertDom(screen.getByTestId("xml-element-firstName-input"), 'value', "Alice", false);
      assertDom(screen.getByTestId("xml-attr-person-age"), 'value', 31, false);
      assertDom(screen.queryByTestId("xml-element-legalName-input"), 'in-document', undefined, true);
      fireEvent.change(choice(), { target: { value: "company" } });
      expandChoice();
      assertDom(screen.getByTestId("xml-element-legalName-input"), 'value', "Acme", false);
      assertDom(screen.getByTestId("xml-attr-company-registration"), 'value', "R123", false);
    }
  );

  each(test, ["xml-instance-form-expanded", "custom-layout-key"])(
    "XSD authoring does not depend on storage key %s",
    (expansionStateKey) => {
      const value = parseMarkup(
        '<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema"><xs:element name="entry" type="xs:string"/></xs:schema>',
        "xml"
      );
      renderForm(
        <XmlInstanceForm
          schema={metaSchema}
          rootSchema={value}
          value={value}
          onChange={mockFunction()}
          autoExpandAll
          expansionStateKey={expansionStateKey}
        />
      );
      assertDom(screen.getByText("Schema Editor"), 'in-document', undefined, false);
      assertDom(screen.getByTestId("xml-name-chip"), 'text-content', "entry", false);
    }
  );

  each(test, [false, true])(
    "repeated complex choices preserve sibling occurrences and order (ordered data: %s)",
    (ordered) => {
      const schema = parseMarkup(
        `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
          <xs:element name="record"><xs:complexType><xs:choice maxOccurs="unbounded">
            <xs:element name="person"><xs:complexType><xs:sequence>
              <xs:element name="firstName" type="xs:string"/>
            </xs:sequence></xs:complexType></xs:element>
            <xs:element name="company"><xs:complexType><xs:sequence>
              <xs:element name="legalName" type="xs:string"/>
            </xs:sequence></xs:complexType></xs:element>
          </xs:choice></xs:complexType></xs:element></xs:schema>`,
        "xml"
      );
      let latest = parseMarkup(
        "<record><person><firstName>Alice</firstName></person><person><firstName>Bob</firstName></person></record>",
        "xml"
      );
      if (!ordered)
        delete (latest as Record<string, Record<string, unknown>>).record
          .__childrenInOrder;
      function Editor() {
        const [value, setValue] = React.useState(latest);
        return (
          <XmlInstanceForm
            schema={schema}
            rootSchema={schema}
            value={value}
            autoExpandAll
            onChange={(next) => {
              latest = next;
              setValue(next);
            }}
          />
        );
      }
      renderForm(<Editor />);
      const people = screen.getAllByRole("combobox", {
        name: "Select person type",
      });
      assertLength(people, 2, false);
      fireEvent.change(people[1], { target: { value: "company" } });
      const company = screen.getByRole("combobox", {
        name: "Select company type",
      });
      fireEvent.click(
        within(company.parentElement!).getByRole("button", { name: "Expand" })
      );
      fireEvent.change(screen.getByTestId("xml-element-legalName-input"), {
        target: { value: "Acme" },
      });
      const doc = new DOMParser().parseFromString(
        serializeMarkup(latest, "xml"),
        "application/xml"
      );
      assertEqual(doc.querySelector("parsererror"), null, false, false);
      assertEqual(Array.from(doc.documentElement.children).map((node) => node.tagName), ["person", "company"], true, false);
      assertEqual(doc.querySelector("firstName")?.textContent?.trim(), "Alice", false, false);
      assertEqual(doc.querySelector("company firstName"), null, false, false);
      assertEqual(doc.querySelector("company legalName")?.textContent?.trim(), "Acme", false, false);
      fireEvent.change(company, { target: { value: "person" } });
      const restored = new DOMParser().parseFromString(
        serializeMarkup(latest, "xml"),
        "application/xml"
      );
      assertLength(restored.querySelectorAll("person"), 2, false);
      assertEqual(Array.from(restored.querySelectorAll("firstName")).map((node) =>
          node.textContent?.trim()
        ), ["Alice", "Bob"], true, false);
    }
  );

  each(test, ["", "xs:"])(
    "ordinary %s XML does not become an XSD editor through its storage key or local names",
    (prefix) => {
      const schema = parseMarkup(
        `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
      <xs:element name="element"><xs:complexType><xs:sequence>
        <xs:element name="attribute" type="xs:string"/>
        <xs:element name="sequence" type="xs:string"/>
      </xs:sequence></xs:complexType></xs:element></xs:schema>`,
        "xml"
      );
      const value = parseMarkup(
        `<${prefix}element xmlns:xs="urn:ordinary"><${prefix}attribute>value</${prefix}attribute><${prefix}sequence>text</${prefix}sequence></${prefix}element>`,
        "xml"
      );
      renderForm(
        <XmlInstanceForm
          schema={schema}
          rootSchema={schema}
          value={value}
          onChange={mockFunction()}
          autoExpandAll
          expansionStateKey="xml-schema-form-expanded"
        />
      );
      assertDom(screen.queryByText("Element Editor"), 'in-document', undefined, true);
      assertDom(screen.queryByText("Attribute Editor"), 'in-document', undefined, true);
      assertDom(screen.queryByRole("button", { name: "Convert to ComplexType" }), 'in-document', undefined, true);
      assertDom(screen.getByTestId("xml-element-attribute-input"), 'value', "value", false);
      assertDom(screen.getByTestId("xml-element-sequence-input"), 'value', "text", false);
    }
  );

  test("XSD documents remain editable with authoring controls disabled", () => {
    let latest = parseMarkup(
      '<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema"><xs:element name="entry" type="xs:string"/></xs:schema>',
      "xml"
    );
    function Editor() {
      const [value, setValue] = React.useState(latest);
      return (
        <XmlInstanceForm
          schema={metaSchema}
          rootSchema={value}
          value={value}
          xsdAuthoring={false}
          autoExpandAll
          expansionStateKey="generic-xsd"
          onChange={(next) => {
            latest = next;
            setValue(next);
          }}
        />
      );
    }
    renderForm(<Editor />);
    assertDom(screen.queryByText("Schema Editor"), 'in-document', undefined, true);
    const chip = screen.getByTestId("xml-name-chip");
    fireEvent.click(
      within(chip.parentElement!).getByRole("button", { name: "Expand" })
    );
    assertDom(screen.queryByText("Element Editor"), 'in-document', undefined, true);
    const name = screen.getByTestId("xml-attr-xs_element-name");
    fireEvent.change(name, { target: { value: "renamed" } });
    const doc = new DOMParser().parseFromString(
      serializeMarkup(latest, "xml"),
      "application/xml"
    );
    assertEqual(doc.querySelector("parsererror"), null, false, false);
    assertEqual(doc
        .getElementsByTagNameNS(
          "http://www.w3.org/2001/XMLSchema",
          "element"
        )[0]
        .getAttribute("name"), "renamed", false, false);
  });

  test("XSD facets use generic child and attribute editors without duplicate presentation", () => {
    let latest = parseMarkup(
      `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
      <xs:simpleType name="Color"><xs:restriction base="xs:string">
        <xs:enumeration value="red"/><xs:enumeration value="green"/>
        <xs:minLength value="1"/>
      </xs:restriction></xs:simpleType></xs:schema>`,
      "xml"
    );
    function Editor() {
      const [value, setValue] = React.useState(latest);
      return (
        <XmlInstanceForm
          schema={metaSchema}
          rootSchema={value}
          value={value}
          xsdAuthoring={false}
          autoExpandAll
          onChange={(next) => {
            latest = next;
            setValue(next);
          }}
        />
      );
    }
    renderForm(<Editor />);
    for (let depth = 0; depth < 5; depth += 1) {
      const expanders = screen.queryAllByRole("button", { name: "Expand" });
      if (expanders.length === 0) break;
      expanders.forEach((button) => fireEvent.click(button));
    }
    assertLength(screen.getAllByDisplayValue("red"), 1, false);
    assertLength(screen.getAllByDisplayValue("green"), 1, false);
    assertDom(screen.queryByText(/Enumeration Values/), 'in-document', undefined, true);
    fireEvent.change(screen.getByDisplayValue("green"), {
      target: { value: "lime" },
    });
    const doc = new DOMParser().parseFromString(
      serializeMarkup(latest, "xml"),
      "application/xml"
    );
    assertEqual(doc.querySelector("parsererror"), null, false, false);
    assertEqual(Array.from(
        doc.getElementsByTagNameNS(
          "http://www.w3.org/2001/XMLSchema",
          "enumeration"
        )
      ).map((node) => node.getAttribute("value")), ["red", "lime"], true, false);
    assertEqual(doc
        .getElementsByTagNameNS(
          "http://www.w3.org/2001/XMLSchema",
          "minLength"
        )[0]
        .getAttribute("value"), "1", false, false);
  });
});
