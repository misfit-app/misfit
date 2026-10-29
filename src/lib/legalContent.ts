import type { Lang } from "@/lib/i18n";

export type LegalSection = {
  heading: string;
  /** Plain paragraphs. */
  body?: string[];
  /** Optional bullet list rendered after the paragraphs. */
  bullets?: string[];
};

export type LegalDoc = {
  eyebrow: string;
  title: string;
  intro: string;
  updated: string;
  sections: LegalSection[];
};

export const CONTACT_EMAIL = "misfit@misfitapp.com";
const LAST_UPDATED = "13 August 2026";
const LAST_UPDATED_DE = "13. August 2026";
const LAST_UPDATED_PT = "13 de agosto de 2026";

/* ------------------------------------------------------------------ */
/* Impressum — legally required in German (TMG / DDG § 5)              */
/* ------------------------------------------------------------------ */

export const impressumDE: LegalDoc = {
  eyebrow: "rechtliches",
  title: "Impressum",
  intro: "Angaben gemäß § 5 DDG",
  updated: `Stand: ${LAST_UPDATED_DE}`,
  sections: [
    {
      heading: "Anbieterin",
      body: [
        "Ana Soares\nBillstedter Hauptstrasse 98\n22117 Hamburg, Deutschland",
        `Kontakt: ${CONTACT_EMAIL}`,
      ],
    },
    {
      heading: "Verantwortlich für den Inhalt",
      body: ["Ana Soares, Anschrift wie oben"],
    },
    {
      heading: "Hinweis",
      body: [
        "misfit wird von einer Einzelperson betrieben. Es handelt sich nicht um ein eingetragenes Unternehmen und es besteht keine Eintragung im Handelsregister sowie keine Umsatzsteuer-Identifikationsnummer.",
      ],
    },
    {
      heading: "EU-Streitschlichtung",
      body: [
        "Die Europäische Kommission stellt eine Plattform zur Online-Streitbeilegung (OS) bereit: https://ec.europa.eu/consumers/odr. Wir sind nicht bereit und nicht verpflichtet, an Streitbeilegungsverfahren vor einer Verbraucherschlichtungsstelle teilzunehmen.",
      ],
    },
    {
      heading: "Haftung für Inhalte und Links",
      body: [
        "Als Diensteanbieterin bin ich gemäß § 7 Abs. 1 DDG für eigene Inhalte auf diesen Seiten nach den allgemeinen Gesetzen verantwortlich. Für Inhalte externer Links ist stets der jeweilige Anbieter der verlinkten Seiten verantwortlich. Bei Bekanntwerden von Rechtsverletzungen werden entsprechende Inhalte umgehend entfernt.",
      ],
    },
  ],
};

/* ------------------------------------------------------------------ */
/* Privacy Policy                                                      */
/* ------------------------------------------------------------------ */

const privacyEN: LegalDoc = {
  eyebrow: "legal",
  title: "privacy policy",
  intro:
    "This policy explains what misfit collects, why, who processes it, and how you stay in control. misfit is operated by Ana Soares, Billstedter Hauptstrasse 98, 22117 Hamburg, Germany — the controller under the GDPR.",
  updated: `Last updated: ${LAST_UPDATED}`,
  sections: [
    {
      heading: "1. What we collect",
      body: ["misfit works without an account. If you create one, we collect more."],
      bullets: [
        "Account data: your email address and authentication data (a hashed password and session tokens) when you choose to save your progress.",
        "Anonymous session identifier: a random ID stored on your device so guests can keep their wardrobe and results.",
        "Uploaded photos: style references and photos of garments you add to your wardrobe; previously stored analysis photos remain until deleted.",
        "Derived analysis data: style preferences, garment attributes, category proportions, manual outfit analyses and previously saved analysis data.",
        "Preferences: language, onboarding state, shopping list and app settings.",
        "Basic technical data: device/browser information and error logs needed to keep the service running.",
      ],
    },
    {
      heading: "2. Sensitive nature of photos",
      body: [
        "Photos of your face and body are personal data that can reveal your appearance. We treat them accordingly: they are used only to produce your styling analysis, are never sold, never used for advertising, and are never used to train third-party AI models beyond what is described below.",
      ],
    },
    {
      heading: "3. Third-party AI providers and processors",
      body: [
        "misfit cannot produce your analysis without sending your images and text input to specialist providers. They act as data processors on our behalf, under data processing agreements, and may only use the data to deliver the requested service.",
      ],
      bullets: [
        "Anthropic — previously used for styling analysis. The current manual outfit flow uses local attribute-based rules and does not send selected garments to this provider.",
        "OpenAI — image generation for illustrated garment suggestions. Receives text prompts describing pieces; it does not receive your selfies for this purpose.",
        "Lovable AI Gateway — routes AI requests to the model providers above and to Google Gemini for text-based styling responses.",
        "Supabase (backend, database, authentication and file storage, hosted in the EU) — stores your account, wardrobe items, photos and analysis results.",
        "Microsoft Clarity — anonymised product analytics used to understand how the app is used.",
      ],
    },
    {
      heading: "4. International transfers",
      body: [
        "Some processors (notably OpenAI, Anthropic and Microsoft) are based in the United States. Transfers rely on the EU Standard Contractual Clauses and, where applicable, the EU–US Data Privacy Framework.",
      ],
    },
    {
      heading: "5. Legal basis",
      bullets: [
        "Consent (Art. 6(1)(a) GDPR): uploading photos and running the AI analysis. You give consent by choosing to upload; you can withdraw it at any time by deleting the photos or your account.",
        "Contract (Art. 6(1)(b) GDPR): providing your account, wardrobe and saved results.",
        "Legitimate interest (Art. 6(1)(f) GDPR): keeping the service secure, debugging errors and understanding aggregate usage.",
      ],
    },
    {
      heading: "6. Retention",
      bullets: [
        "Photos and analysis results: kept until you delete them or delete your account.",
        "Guest (anonymous) data: kept for up to 12 months of inactivity, then deleted.",
        "Account data: kept while your account exists, deleted within 30 days of a deletion request.",
        "Error logs and analytics: retained for a maximum of 12 months.",
        "AI providers process data transiently and do not retain it as part of a long-term profile of you.",
      ],
    },
    {
      heading: "7. Your rights",
      body: [
        `Under the GDPR you may request access, rectification, erasure, restriction, data portability, and object to processing based on legitimate interest. You may also withdraw consent at any time without affecting past processing. Write to ${CONTACT_EMAIL} and we will respond within 30 days. You also have the right to complain to a supervisory authority — in our case the Hamburgische Beauftragte für Datenschutz und Informationsfreiheit.`,
      ],
    },
    {
      heading: "8. Deleting your data",
      body: [
        `You can delete individual wardrobe photos in the app at any time. To delete your account, all photos and all derived analysis data, email ${CONTACT_EMAIL} from your registered address.`,
      ],
    },
    {
      heading: "9. Cookies and local storage",
      body: ["misfit uses no advertising cookies and no cross-site tracking."],
      bullets: [
        "Essential (no consent required): local storage for your session ID, language choice, onboarding progress and cached results; authentication tokens for signed-in users.",
        "Non-essential (consent required): Microsoft Clarity product analytics. Where consent is required in your jurisdiction, it is requested before non-essential analytics are activated, and you can object at any time via the contact email.",
      ],
    },
    {
      heading: "10. Security",
      body: [
        "Data is transmitted over TLS and stored with access controls that scope every record to your account or anonymous session. No system is perfectly secure, but we work to keep exposure minimal and to fix issues quickly.",
      ],
    },
    {
      heading: "11. Children",
      body: ["misfit is not intended for children under 16. We do not knowingly collect their data."],
    },
    {
      heading: "12. Changes and contact",
      body: [
        `We may update this policy as misfit evolves; the date above always reflects the current version. For any data protection matter, contact ${CONTACT_EMAIL}.`,
      ],
    },
  ],
};

const privacyPT: LegalDoc = {
  eyebrow: "jurídico",
  title: "política de privacidade",
  intro:
    "Esta política explica o que o misfit coleta, por quê, quem processa esses dados e como você mantém o controle. O misfit é operado por Ana Soares, Billstedter Hauptstrasse 98, 22117 Hamburgo, Alemanha — a controladora nos termos do GDPR.",
  updated: `Última atualização: ${LAST_UPDATED_PT}`,
  sections: [
    {
      heading: "1. O que coletamos",
      body: ["O misfit funciona sem conta. Se você criar uma, coletamos mais dados."],
      bullets: [
        "Dados da conta: seu e-mail e dados de autenticação (senha com hash e tokens de sessão) quando você escolhe salvar seu progresso.",
        "Identificador de sessão anônima: um ID aleatório salvo no seu dispositivo para que visitantes mantenham guarda-roupa e resultados.",
        "Fotos enviadas: referências de estilo e fotos das peças do guarda-roupa; fotos de análises anteriores são mantidas até serem excluídas.",
        "Dados derivados: preferências de estilo, atributos das peças, proporções das categorias, análises de combinações manuais e dados de análises anteriores.",
        "Preferências: idioma, progresso de onboarding, lista de compras e configurações.",
        "Dados técnicos básicos: informações do dispositivo/navegador e logs de erro necessários para manter o serviço no ar.",
      ],
    },
    {
      heading: "2. Natureza sensível das fotos",
      body: [
        "Fotos do seu rosto e corpo são dados pessoais que revelam sua aparência. Elas são usadas apenas para gerar sua análise de estilo, nunca são vendidas, nunca usadas para publicidade e não são usadas para treinar modelos de IA de terceiros além do descrito abaixo.",
      ],
    },
    {
      heading: "3. Provedores de IA e operadores terceiros",
      body: [
        "O misfit não consegue gerar sua análise sem enviar suas imagens e textos a provedores especializados. Eles atuam como operadores em nosso nome, sob contratos de processamento de dados, e só podem usar os dados para prestar o serviço solicitado.",
      ],
      bullets: [
        "Anthropic — usado anteriormente para análise de estilo. O fluxo manual atual usa regras locais sobre os atributos e não envia as peças selecionadas a esse provedor.",
        "OpenAI — geração de imagens para sugestões ilustradas de peças. Recebe apenas descrições em texto, não suas selfies.",
        "Lovable AI Gateway — encaminha as requisições de IA aos provedores acima e ao Google Gemini para respostas de texto.",
        "Supabase (backend, banco de dados, autenticação e armazenamento de arquivos, hospedado na UE) — guarda sua conta, peças, fotos e resultados.",
        "Microsoft Clarity — análise de uso anonimizada do produto.",
      ],
    },
    {
      heading: "4. Transferências internacionais",
      body: [
        "Alguns operadores (OpenAI, Anthropic e Microsoft) estão nos Estados Unidos. As transferências se baseiam nas Cláusulas Contratuais Padrão da UE e, quando aplicável, no EU–US Data Privacy Framework.",
      ],
    },
    {
      heading: "5. Base legal",
      bullets: [
        "Consentimento (art. 6.º, n.º 1, al. a, GDPR): envio de fotos e execução da análise por IA. Pode ser retirado a qualquer momento apagando as fotos ou a conta.",
        "Execução de contrato (al. b): fornecer sua conta, guarda-roupa e resultados salvos.",
        "Interesse legítimo (al. f): segurança do serviço, correção de erros e uso agregado.",
      ],
    },
    {
      heading: "6. Retenção",
      bullets: [
        "Fotos e resultados: mantidos até você apagá-los ou apagar sua conta.",
        "Dados de visitante (anônimos): até 12 meses de inatividade, depois excluídos.",
        "Dados da conta: mantidos enquanto a conta existir; excluídos em até 30 dias após o pedido.",
        "Logs de erro e analytics: no máximo 12 meses.",
        "Os provedores de IA processam os dados de forma transitória e não mantêm um perfil de longo prazo sobre você.",
      ],
    },
    {
      heading: "7. Seus direitos",
      body: [
        `Nos termos do GDPR você pode solicitar acesso, retificação, exclusão, limitação, portabilidade e opor-se ao tratamento baseado em interesse legítimo, além de retirar o consentimento a qualquer momento. Escreva para ${CONTACT_EMAIL} e responderemos em até 30 dias. Você também pode reclamar junto à autoridade de proteção de dados competente (no nosso caso, a autoridade de Hamburgo).`,
      ],
    },
    {
      heading: "8. Excluir seus dados",
      body: [
        `Você pode apagar fotos do guarda-roupa no app a qualquer momento. Para excluir a conta, todas as fotos e todos os dados derivados, escreva para ${CONTACT_EMAIL} a partir do e-mail cadastrado.`,
      ],
    },
    {
      heading: "9. Cookies e armazenamento local",
      body: ["O misfit não usa cookies de publicidade nem rastreamento entre sites."],
      bullets: [
        "Essenciais (sem consentimento): armazenamento local do ID de sessão, idioma, progresso e resultados em cache; tokens de autenticação para quem tem conta.",
        "Não essenciais (com consentimento): analytics do Microsoft Clarity. Onde o consentimento é exigido, ele é solicitado antes da ativação e você pode se opor a qualquer momento pelo e-mail de contato.",
      ],
    },
    {
      heading: "10. Segurança",
      body: [
        "Os dados trafegam por TLS e são armazenados com controles de acesso que limitam cada registro à sua conta ou sessão anônima.",
      ],
    },
    {
      heading: "11. Crianças",
      body: ["O misfit não é destinado a menores de 16 anos."],
    },
    {
      heading: "12. Alterações e contato",
      body: [
        `Esta política pode ser atualizada conforme o misfit evolui. Para qualquer questão de proteção de dados, escreva para ${CONTACT_EMAIL}.`,
      ],
    },
  ],
};

/* ------------------------------------------------------------------ */
/* Terms of Service                                                    */
/* ------------------------------------------------------------------ */

const termsEN: LegalDoc = {
  eyebrow: "legal",
  title: "terms of service",
  intro:
    "These terms govern your use of misfit, operated by Ana Soares, Billstedter Hauptstrasse 98, 22117 Hamburg, Germany. By using misfit you agree to them.",
  updated: `Last updated: ${LAST_UPDATED}`,
  sections: [
    {
      heading: "1. The service",
      body: [
        "misfit is a personal styling tool for style references, garment organization and manual outfit assembly. It is currently in beta and is offered free of charge.",
      ],
    },
    {
      heading: "2. Beta and availability",
      body: [
        "misfit is provided on an as-is and as-available basis during beta. Features may change, break or be removed, results may be recalculated, and downtime or data loss can occur. We do not guarantee uninterrupted availability.",
      ],
    },
    {
      heading: "3. Guidance only — no guarantees",
      body: [
        "Style preferences, organization targets and outfit analysis are subjective guidance based on your selections and garment attributes. They are opinions, not professional, medical, psychological or financial advice, and they are not guaranteed to be accurate, complete or suitable for you. Always use your own judgement before making purchases or other decisions based on misfit's output.",
      ],
    },
    {
      heading: "4. Your account and content",
      bullets: [
        "You are responsible for keeping your login credentials secure.",
        "You must have the right to upload every photo you submit, and you must not upload photos of other people without their consent.",
        "You keep ownership of your photos. You grant us a limited licence to process and store them solely to operate the service for you.",
        "Do not upload unlawful, abusive or infringing content, and do not attempt to disrupt, reverse engineer, scrape or overload the service.",
      ],
    },
    {
      heading: "5. AI-generated content",
      body: [
        "Some garment images are AI illustrations, clearly labelled as such. They represent an idea of a piece, not a real product for sale, and no seller, price or availability is implied.",
      ],
    },
    {
      heading: "6. Limitation of liability",
      body: [
        "To the maximum extent permitted by law, we are not liable for indirect, incidental or consequential damages, lost profits, wasted expenditure or lost data arising from your use of misfit. Nothing in these terms limits liability for intent, gross negligence, injury to life, body or health, or any other liability that cannot legally be excluded. For simple negligence we are liable only for breach of an essential contractual duty, limited to typical foreseeable damage.",
      ],
    },
    {
      heading: "7. Termination",
      body: [
        "You may stop using misfit and request deletion of your account at any time. We may suspend or terminate access if these terms are breached or if the service is discontinued.",
      ],
    },
    {
      heading: "8. Changes",
      body: [
        "We may update these terms. Continued use after an update means you accept the new version; the date above shows the current one.",
      ],
    },
    {
      heading: "9. Governing law and contact",
      body: [
        `German law applies, excluding its conflict-of-law rules and without removing mandatory consumer protections in your country of residence. Questions: ${CONTACT_EMAIL}.`,
      ],
    },
  ],
};

const termsPT: LegalDoc = {
  eyebrow: "jurídico",
  title: "termos de uso",
  intro:
    "Estes termos regem o uso do misfit, operado por Ana Soares, Billstedter Hauptstrasse 98, 22117 Hamburgo, Alemanha. Ao usar o misfit você concorda com eles.",
  updated: `Última atualização: ${LAST_UPDATED_PT}`,
  sections: [
    {
      heading: "1. O serviço",
      body: [
        "O misfit é uma ferramenta de estilo pessoal para referências, organização de peças e montagem manual de looks. Está em beta e é oferecido gratuitamente.",
      ],
    },
    {
      heading: "2. Beta e disponibilidade",
      body: [
        "O misfit é fornecido no estado em que se encontra durante o beta. Recursos podem mudar, falhar ou ser removidos, resultados podem ser recalculados e pode haver indisponibilidade ou perda de dados.",
      ],
    },
    {
      heading: "3. Apenas orientação — sem garantias",
      body: [
        "Preferências de estilo, metas de organização e análises de looks são orientações subjetivas baseadas nas suas escolhas e nos atributos das peças. São opiniões, não aconselhamento profissional, médico, psicológico ou financeiro, e não há garantia de precisão ou adequação. Use seu próprio julgamento antes de comprar algo.",
      ],
    },
    {
      heading: "4. Sua conta e seu conteúdo",
      bullets: [
        "Você é responsável por manter suas credenciais seguras.",
        "Você deve ter direito sobre cada foto enviada e não pode enviar fotos de outras pessoas sem consentimento.",
        "As fotos continuam sendo suas. Você nos concede uma licença limitada para processá-las e armazená-las apenas para operar o serviço.",
        "Não envie conteúdo ilegal, abusivo ou que viole direitos, nem tente interromper, fazer engenharia reversa ou sobrecarregar o serviço.",
      ],
    },
    {
      heading: "5. Conteúdo gerado por IA",
      body: [
        "Algumas imagens de peças são ilustrações de IA, sinalizadas como tal. Representam uma ideia de peça, não um produto real à venda.",
      ],
    },
    {
      heading: "6. Limitação de responsabilidade",
      body: [
        "Na máxima extensão permitida por lei, não respondemos por danos indiretos, incidentais ou consequenciais, lucros cessantes ou perda de dados decorrentes do uso do misfit. Nada aqui limita a responsabilidade por dolo, culpa grave, danos à vida, ao corpo ou à saúde, ou outra responsabilidade que não possa ser excluída por lei.",
      ],
    },
    {
      heading: "7. Encerramento",
      body: [
        "Você pode parar de usar o misfit e pedir a exclusão da conta a qualquer momento. Podemos suspender o acesso em caso de violação destes termos ou descontinuação do serviço.",
      ],
    },
    {
      heading: "8. Alterações",
      body: ["Podemos atualizar estes termos. O uso continuado após a atualização significa aceitação."],
    },
    {
      heading: "9. Lei aplicável e contato",
      body: [
        `Aplica-se a lei alemã, sem prejuízo das proteções obrigatórias ao consumidor no seu país de residência. Dúvidas: ${CONTACT_EMAIL}.`,
      ],
    },
  ],
};

export function getPrivacy(lang: Lang): LegalDoc {
  return lang === "pt-BR" ? privacyPT : privacyEN;
}

export function getTerms(lang: Lang): LegalDoc {
  return lang === "pt-BR" ? termsPT : termsEN;
}
