// AgentCV skill taxonomy.
//
// One list of canonical skills, each with the words a job post or a résumé may use for
// it. The matcher maps both sides onto these ids, so "Model Context Protocol" in a job
// post and "MCP" in a résumé count as the same skill.
//
// Pure data and functions: no DOM, no fetch. The page, the bridge frame, the recruiter
// site and the Node tests all import this file.

/**
 * Canonical skills. `aliases` are matched as whole words or phrases, case-insensitive.
 * Keep aliases specific: a loose alias (such as "ai") would match almost any job post.
 */
export const SKILLS = [
  // Agents and LLMs
  { id: "llm_agents", label: "LLM agents", group: "AI", aliases: ["llm agent", "llm agents", "ai agent", "ai agents", "agentic", "agentic ai", "autonomous agents", "agent workflows", "multi-agent", "multi agent", "agents"] },
  { id: "tool_calling", label: "Tool calling", group: "AI", aliases: ["tool calling", "tool use", "function calling", "tool-use", "tool-calling"] },
  { id: "mcp", label: "MCP (Model Context Protocol)", group: "AI", aliases: ["mcp", "model context protocol", "mcp server", "mcp servers"] },
  { id: "llms", label: "LLMs", group: "AI", aliases: ["llm", "llms", "large language model", "large language models", "genai", "generative ai", "gpt", "gemini", "claude"] },
  { id: "prompt_engineering", label: "Prompt engineering", group: "AI", aliases: ["prompt engineering", "prompting", "prompt design"] },
  { id: "rag", label: "RAG", group: "AI", aliases: ["rag", "retrieval augmented generation", "retrieval-augmented generation", "retrieval pipelines", "retrieval pipeline"] },
  { id: "vector_db", label: "Vector databases", group: "AI", aliases: ["vector database", "vector databases", "vector db", "chromadb", "chroma", "pinecone", "weaviate", "faiss", "semantic search"] },
  { id: "nlp", label: "NLP", group: "AI", aliases: ["nlp", "natural language processing", "text classification"] },
  { id: "hitl", label: "Human-in-the-loop design", group: "AI", aliases: ["human-in-the-loop", "human in the loop", "hitl"] },
  { id: "evals", label: "LLM evaluation", group: "AI", aliases: ["evals", "llm evaluation", "evaluation harness", "benchmarking"] },

  // Machine learning and data
  { id: "ml", label: "Machine learning", group: "ML", aliases: ["machine learning", "ml", "predictive modelling", "predictive modeling"] },
  { id: "deep_learning", label: "Deep learning", group: "ML", aliases: ["deep learning", "neural networks", "pytorch", "tensorflow", "keras"] },
  { id: "computer_vision", label: "Computer vision", group: "ML", aliases: ["computer vision", "visual recognition", "image classification", "object detection"] },
  { id: "sklearn", label: "scikit-learn", group: "ML", aliases: ["scikit-learn", "sklearn", "scikit learn"] },
  { id: "xgboost", label: "Gradient boosting (XGBoost)", group: "ML", aliases: ["xgboost", "gradient boosting", "lightgbm", "random forest"] },
  { id: "recommenders", label: "Recommender systems", group: "ML", aliases: ["recommender", "recommender systems", "recommendation engine", "recommendation systems"] },
  { id: "statistics", label: "Statistics", group: "ML", aliases: ["statistics", "statistical modelling", "statistical modeling", "gam", "gams", "regression"] },
  { id: "optimization", label: "Optimisation", group: "ML", aliases: ["optimisation", "optimization", "multi-objective", "nsga-ii", "genetic algorithms"] },
  { id: "anomaly_detection", label: "Anomaly detection", group: "ML", aliases: ["anomaly detection", "outlier detection"] },
  { id: "fraud_detection", label: "Fraud and scam detection", group: "ML", aliases: ["fraud detection", "fraud", "scam detection", "phishing detection", "phishing"] },
  { id: "data_engineering", label: "Data engineering", group: "Data", aliases: ["data engineering", "etl", "data pipelines", "data pipeline", "redshift", "data warehouse"] },
  { id: "pandas", label: "pandas", group: "Data", aliases: ["pandas", "numpy"] },
  { id: "sql", label: "SQL", group: "Data", aliases: ["sql", "postgres", "postgresql", "mysql", "redshift"] },
  { id: "nosql", label: "NoSQL databases", group: "Data", aliases: ["nosql", "mongodb", "redis", "dynamodb"] },
  { id: "graph_db", label: "Graph databases", group: "Data", aliases: ["graph database", "graph databases", "neo4j", "falkordb", "cypher"] },
  { id: "document_ai", label: "Document AI and extraction", group: "Data", aliases: ["document ai", "document extraction", "data extraction", "ocr", "invoice processing"] },

  // Security
  { id: "ai_security", label: "AI security", group: "Security", aliases: ["ai security", "ml security", "llm security", "model security", "adversarial", "prompt injection"] },
  { id: "fuzzing", label: "Fuzzing", group: "Security", aliases: ["fuzzing", "fuzzer", "fuzz testing", "fuzz"] },
  { id: "security", label: "Security engineering", group: "Security", aliases: ["security", "cybersecurity", "cyber security", "appsec", "threat detection", "security alerts", "security operations"] },

  // Languages
  { id: "python", label: "Python", group: "Languages", aliases: ["python"] },
  { id: "typescript", label: "TypeScript", group: "Languages", aliases: ["typescript"] },
  { id: "javascript", label: "JavaScript", group: "Languages", aliases: ["javascript", "js", "es modules"] },
  { id: "kotlin", label: "Kotlin", group: "Languages", aliases: ["kotlin"] },
  { id: "java", label: "Java", group: "Languages", aliases: ["java"] },
  { id: "go", label: "Go", group: "Languages", aliases: ["golang", "go lang"] },
  { id: "rust", label: "Rust", group: "Languages", aliases: ["rust"] },
  { id: "cpp", label: "C/C++", group: "Languages", aliases: ["c++", "cpp", "c/c++"] },

  // Web and apps
  { id: "react", label: "React", group: "Web", aliases: ["react", "react.js", "reactjs", "next.js", "nextjs"] },
  { id: "fastapi", label: "FastAPI", group: "Web", aliases: ["fastapi"] },
  { id: "flask", label: "Flask", group: "Web", aliases: ["flask"] },
  { id: "nodejs", label: "Node.js", group: "Web", aliases: ["node.js", "nodejs", "express.js", "expressjs"] },
  { id: "rest_api", label: "APIs (REST)", group: "Web", aliases: ["rest api", "rest apis", "restful", "api design", "openapi", "api development"] },
  { id: "android", label: "Android", group: "Web", aliases: ["android", "android development"] },
  { id: "webrtc", label: "WebRTC", group: "Web", aliases: ["webrtc"] },
  { id: "streamlit", label: "Streamlit", group: "Web", aliases: ["streamlit"] },
  { id: "browser_extensions", label: "Browser extensions", group: "Web", aliases: ["browser extension", "browser extensions", "chrome extension"] },
  { id: "testing", label: "Test automation", group: "Web", aliases: ["test automation", "automated testing", "playwright", "selenium", "api testing", "e2e testing"] },

  // Cloud and infrastructure
  { id: "aws", label: "AWS", group: "Cloud", aliases: ["aws", "amazon web services", "lambda", "s3", "ec2"] },
  { id: "gcp", label: "Google Cloud", group: "Cloud", aliases: ["gcp", "google cloud", "google cloud platform", "vertex ai"] },
  { id: "azure", label: "Azure", group: "Cloud", aliases: ["azure", "microsoft azure"] },
  { id: "docker", label: "Docker", group: "Cloud", aliases: ["docker", "containers", "containerisation", "containerization", "docker compose"] },
  { id: "kubernetes", label: "Kubernetes", group: "Cloud", aliases: ["kubernetes", "k8s"] },
  { id: "networking", label: "Networking (WAN)", group: "Cloud", aliases: ["networking", "wan", "network engineering", "network changes", "telemetry"] },
  { id: "devops", label: "DevOps and CI/CD", group: "Cloud", aliases: ["devops", "ci/cd", "cicd", "github actions", "nginx", "pm2"] },

  // Broader skills, so the résumé checker works for more than AI roles
  { id: "excel", label: "Excel", group: "Data", aliases: ["excel", "microsoft excel", "spreadsheets", "vlookup", "pivot tables"] },
  { id: "bi", label: "BI dashboards", group: "Data", aliases: ["power bi", "powerbi", "tableau", "looker", "metabase", "bi dashboards", "dashboards", "dashboard"] },
  { id: "data_analysis", label: "Data analysis", group: "Data", aliases: ["data analysis", "data analytics", "analytics", "data analyst", "a/b testing", "ab testing"] },
  { id: "spark", label: "Spark / big data", group: "Data", aliases: ["spark", "pyspark", "hadoop", "databricks", "big data", "kafka", "airflow"] },
  { id: "html_css", label: "HTML and CSS", group: "Web", aliases: ["html", "css", "html5", "css3", "tailwind", "sass"] },
  { id: "angular_vue", label: "Angular / Vue", group: "Web", aliases: ["angular", "vue", "vue.js", "vuejs", "svelte"] },
  { id: "ios", label: "iOS (Swift)", group: "Web", aliases: ["ios", "swift", "swiftui", "xcode"] },
  { id: "flutter", label: "Flutter / React Native", group: "Web", aliases: ["flutter", "dart", "react native"] },
  { id: "csharp", label: "C# / .NET", group: "Languages", aliases: ["c#", ".net", "dotnet", "asp.net"] },
  { id: "php", label: "PHP", group: "Languages", aliases: ["php", "laravel"] },
  { id: "spring", label: "Spring Boot", group: "Web", aliases: ["spring boot", "springboot", "spring framework"] },
  { id: "graphql", label: "GraphQL", group: "Web", aliases: ["graphql", "apollo"] },
  { id: "git", label: "Git", group: "Cloud", aliases: ["git", "github", "gitlab", "version control"] },
  { id: "linux", label: "Linux", group: "Cloud", aliases: ["linux", "unix", "bash", "shell scripting"] },
  { id: "terraform", label: "Infrastructure as code", group: "Cloud", aliases: ["terraform", "infrastructure as code", "iac", "cloudformation", "ansible"] },
  { id: "microservices", label: "Microservices", group: "Cloud", aliases: ["microservices", "microservice", "distributed systems", "system design"] },
  { id: "mlops", label: "MLOps", group: "ML", aliases: ["mlops", "mlflow", "model deployment", "kubeflow", "sagemaker"] },
  { id: "llm_finetuning", label: "LLM fine-tuning", group: "AI", aliases: ["fine-tuning", "fine tuning", "finetuning", "lora", "peft", "hugging face", "huggingface", "transformers"] },
  { id: "project_management", label: "Project management", group: "Practice", aliases: ["project management", "jira", "stakeholder management", "roadmap", "roadmaps"] },
  { id: "agile", label: "Agile / Scrum", group: "Practice", aliases: ["agile", "scrum", "kanban", "sprint planning"] },
  { id: "product_management", label: "Product management", group: "Practice", aliases: ["product management", "product manager", "product roadmap", "user research", "prd"] },
  { id: "marketing", label: "Digital marketing", group: "Practice", aliases: ["digital marketing", "seo", "google ads", "content marketing", "social media marketing", "growth marketing"] },
  { id: "sales", label: "Sales and CRM", group: "Practice", aliases: ["sales", "crm", "salesforce", "hubspot", "business development", "lead generation"] },
  { id: "consulting", label: "Consulting", group: "Practice", aliases: ["consulting", "consultant", "client engagement"] },

  // Ways of working
  { id: "research", label: "Research", group: "Practice", aliases: ["research", "research engineer", "publications", "research paper"] },
  { id: "teaching", label: "Teaching and mentoring", group: "Practice", aliases: ["teaching", "teaching assistant", "mentoring", "mentorship"] },
  { id: "product_design", label: "Product design", group: "Practice", aliases: ["product design", "figma", "ux", "ui design"] },
  { id: "fintech", label: "Finance domain", group: "Practice", aliases: ["fintech", "finance", "banking", "securities", "lending", "investment", "nbfc"] },
  { id: "healthcare", label: "Healthcare data", group: "Practice", aliases: ["healthcare", "neuroimaging", "mri", "medical data", "e-health"] },
];

const BY_ID = new Map(SKILLS.map((skill) => [skill.id, skill]));

/**
 * Escape a string for use inside a regular expression.
 *
 * :param text: Any text.
 * :return: The text with regex metacharacters escaped.
 */
/**
 * Skills that are evidence of a broader skill. Used only to show "related" lines in the
 * résumé checker; a related line never counts as the skill itself.
 */
export const RELATED = {
  ml: ["sklearn", "xgboost", "deep_learning", "nlp", "computer_vision", "recommenders", "mlops", "anomaly_detection"],
  deep_learning: ["computer_vision", "llm_finetuning"],
  llms: ["llm_agents", "rag", "llm_finetuning", "prompt_engineering"],
  data_analysis: ["pandas", "sql", "bi", "excel", "statistics"],
  devops: ["docker", "kubernetes", "terraform"],
  security: ["ai_security", "fuzzing"],
  rest_api: ["fastapi", "flask", "nodejs", "spring", "graphql"],
  javascript: ["typescript", "react", "nodejs", "angular_vue"],
};

export function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
}

/**
 * Build a whole-word, case-insensitive pattern for one alias. Word edges are letters
 * and digits, so "c++" and "node.js" still work.
 *
 * :param alias: The alias text.
 * :return: A RegExp.
 */
export function aliasPattern(alias) {
  return new RegExp(`(^|[^a-z0-9])${escapeRegex(alias.toLowerCase())}(?=$|[^a-z0-9])`, "i");
}

const PATTERNS = SKILLS.map((skill) => ({
  skill,
  // A label of one or two letters, such as "Go", is too ambiguous to match as a word.
  patterns: [...(skill.label.length > 2 ? [skill.label] : []), ...skill.aliases].map(aliasPattern),
}));

/**
 * Find the canonical skills a piece of text mentions.
 *
 * :param text: A job post, a project description or any free text.
 * :return: Skill ids, in taxonomy order, without duplicates.
 */
export function skillsInText(text) {
  const haystack = ` ${String(text || "").toLowerCase()} `;
  const found = [];
  for (const { skill, patterns } of PATTERNS) {
    if (patterns.some((pattern) => pattern.test(haystack))) {
      found.push(skill.id);
    }
  }
  return dropShadowedSkills(found);
}

/**
 * Some skills only fired because a broader word matched (for example "agents" inside
 * "llm agents" is fine, but "go" alone is too ambiguous so it has no bare alias). This
 * keeps the list as found; it exists so callers have one place to refine later.
 *
 * :param ids: Skill ids.
 * :return: The same ids.
 */
function dropShadowedSkills(ids) {
  return ids;
}

/**
 * Map one skill phrase, such as "Model Context Protocol" or "fastapi", to a canonical id.
 *
 * :param phrase: One skill as a visitor or agent wrote it.
 * :return: The skill id, or null when the taxonomy has no such skill.
 */
export function canonicalSkill(phrase) {
  const clean = String(phrase || "").trim().toLowerCase();
  if (!clean) {
    return null;
  }
  if (BY_ID.has(clean)) {
    return clean;
  }
  for (const skill of SKILLS) {
    if (skill.label.toLowerCase() === clean || skill.aliases.includes(clean)) {
      return skill.id;
    }
  }
  // A longer phrase, such as "experience with FastAPI services": take its first skill.
  const inside = skillsInText(clean);
  return inside.length ? inside[0] : null;
}

/**
 * Give the readable label of a skill id.
 *
 * :param id: A skill id.
 * :return: Its label, or the id itself when unknown.
 */
export function skillLabel(id) {
  return BY_ID.get(id)?.label || id;
}

/**
 * Give the group of a skill id, such as "AI" or "Cloud".
 *
 * :param id: A skill id.
 * :return: Its group, or "Other".
 */
export function skillGroup(id) {
  return BY_ID.get(id)?.group || "Other";
}
