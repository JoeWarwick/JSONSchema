import styles from "./home.module.css";

export function meta() {
  return [
    { title: "Schema Sculptor | Schema tools for real work" },
    {
      name: "description",
      content: "Explore JSON Schema, YAML, XML/XSD, Entity diagrams, XML transforms, and OpenAPI in one interactive workbench.",
    },
  ];
}

const tools = [
  {
    name: "JSON Schema",
    category: "Structure and validation",
    description: "Design a JSON contract, build a guided data-entry form, and validate instances against your schema.",
    image: "/portfolio/json-schema.png",
    alt: "JSON Schema editor displaying a schema-driven data form",
  },
  {
    name: "YAML",
    category: "Human-readable contracts",
    description: "Work with YAML documents in the same schema-aware editor and keep structure and data in sync.",
    image: "/portfolio/yaml.png",
    alt: "YAML document open in the schema workbench",
  },
  {
    name: "XML / XSD",
    category: "Markup and constraints",
    description: "Explore XML Schema types and constraints, edit XML data, and validate it against an XSD.",
    image: "/portfolio/xml-xsd.png",
    alt: "XML Schema editor showing structured XSD content",
  },
  {
    name: "Entity / EDM",
    category: "Relational modeling",
    description: "Import Entity Framework models, inspect entity relationships, and refine a readable database diagram.",
    image: "/portfolio/entity-edm.png",
    alt: "Entity relationship diagram generated from a C# Entity Framework model",
  },
  {
    name: "Transform",
    category: "XML mapping",
    description: "Map fields and repeating groups between XML documents, preview the result, and export XSLT 1.0.",
    image: "/portfolio/transform.png",
    alt: "XML transformation workbench with source and target mappings",
  },
  {
    name: "OpenAPI",
    category: "API contract design",
    description: "Design an OpenAPI 3.1 contract, edit operations and schemas, and review it in a local Swagger preview.",
    image: "/portfolio/openapi.png",
    alt: "OpenAPI workbench showing API operations and contract preview",
  },
];

export default function Home() {
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <a className={styles.brand} href="/" aria-label="Schema Sculptor home">
          <span className={styles.brandMark} aria-hidden="true">S</span>
          <span>Schema Sculptor</span>
        </a>
        <a className={styles.headerLink} href="/workbench">Open workbench</a>
      </header>

      <section className={styles.hero} aria-labelledby="portfolio-title">
        <div className={styles.heroContent}>
          <p className={styles.eyebrow}>A portfolio of schema tools</p>
          <h1 id="portfolio-title">Make complex data<br />feel <span>clear.</span></h1>
          <p className={styles.intro}>
            One workspace for shaping schemas, mapping XML, modeling data, and designing API contracts.
            Explore the tools, then open the workbench to try them.
          </p>
          <a className={styles.primaryLink} href="/workbench">Explore the workbench</a>
        </div>
        <div className={styles.heroNote} aria-label="Supported workbench types">
          <span>Six focused tools</span>
          <span className={styles.noteDivider} aria-hidden="true" />
          <span>One connected workspace</span>
        </div>
      </section>

      <section className={styles.showcase} aria-labelledby="tools-title">
        <div className={styles.sectionHeading}>
          <div>
            <p className={styles.eyebrow}>The toolkit</p>
            <h2 id="tools-title">Tools for every layer of your data</h2>
          </div>
          <p>From a single schema to connected models and transformations.</p>
        </div>
        <div className={styles.toolGrid}>
          {tools.map((tool, index) => (
            <article className={styles.toolCard} key={tool.name}>
              <a className={styles.screenshotLink} href="/workbench" aria-label={`Open the workbench to explore ${tool.name}`}>
                <img
                  className={styles.screenshot}
                  src={tool.image}
                  alt={tool.alt}
                  loading={index < 2 ? "eager" : "lazy"}
                  width="1200"
                  height="760"
                />
              </a>
              <div className={styles.cardContent}>
                <p className={styles.category}>{tool.category}</p>
                <h3>{tool.name}</h3>
                <p className={styles.description}>{tool.description}</p>
                <a className={styles.cardLink} href="/workbench">Explore tool</a>
              </div>
            </article>
          ))}
        </div>
      </section>

      <footer className={styles.footer}>
        <span>Schema Sculptor</span>
        <a href="/workbench">Open the workbench</a>
      </footer>
    </main>
  );
}
