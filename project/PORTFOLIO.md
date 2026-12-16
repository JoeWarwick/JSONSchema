# Schema Sculptor

Schema Sculptor is a visual workbench for designing and editing schemas, modeling entity relationships, transforming XML, and authoring API contracts.

The screenshots below show the six focused tools available in the [workbench](./app/routes/workbench.tsx).

## JSON Schema

Design a JSON contract, build a guided data-entry form, and validate instances against the schema. This screenshot shows the JSON Instance Form populated with a sample user profile.

![JSON Instance Form showing a sample user's first name, last name, email, and phone](./public/portfolio/json-schema.png)

The form uses the [user profile schema](./public/schemas/user-profile.schema.json).

## YAML

Edit human-readable YAML documents in the schema-aware workbench and keep document structure and data in sync. The screenshot uses the [ODSSchema YAML sample](./public/schemas/oddsschema.yml).

![YAML document open in the schema workbench](./public/portfolio/yaml.png)

## XML / XSD

Explore XML Schema types and constraints, edit XML data, and validate it against an XSD. The screenshot shows the XSD Graph using the compact [XML form controls demo](./public/schemas/xml-form-controls-demo.xsd); the larger [XSLT 1.0 schema](./public/schemas/schema-for-xslt10.xsd) is also available to explore.

![XSD Graph view showing schema types and declarations connected to the schema root](./public/portfolio/xml-xsd.png)

## Entity / EDM

Import Entity Framework models, inspect entity relationships, and refine a readable database diagram. This example uses `CDWSVCModel`; generated diagram layouts keep at least 10px between table boxes.

![Entity relationship diagram generated from a C sharp Entity Framework model](./public/portfolio/entity-edm.png)

## XML Transform

Map fields and repeating groups between XML documents, preview the result, and export XSLT 1.0.

![XML transformation workbench with source and target mappings](./public/portfolio/transform.png)

## OpenAPI

Design an OpenAPI 3.1 contract, edit operations and schemas, and review it in a Swagger preview. The repository includes an [OpenAPI 3.1 JSON Schema](./public/schemas/openapi-3.1.schema.json) for working with the format.

![OpenAPI workbench showing API operations and contract preview](./public/portfolio/openapi.png)

## Run locally

From the `project` directory:

```bash
npm install
npm run dev
```

Open the local development URL printed by the dev server, then choose **Open workbench** to try the tools.
