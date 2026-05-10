export interface PromptTemplate {
  id: string;
  title: string;
  category: string;
  content: string;
  icon: string;
}

export const PROMPT_TEMPLATES: PromptTemplate[] = [
  {
    id: 'video-ad-man',
    title: 'Health Supplement Ad (Male)',
    category: 'Video Ads',
    content: 'Create a realistic video shot on an iPhone 16 Pro with a deep depth of field, featuring a young man in a white tee screaming in a hallway, clutching his head in exaggerated shock. The handheld camera shakes violently as he turns, eyes wide with extreme panic. As the camera moves closer, the man suddenly pulls out a sleek, modern bottle of health supplements and holds it up to the lens, showcasing the product clearly.\n\nDialogue:\n"Oh my god, what is it？"',
    icon: '🎬'
  },
  {
    id: 'video-ad-woman',
    title: 'Shampoo Jubilee Ad (Female)',
    category: 'Video Ads',
    content: 'Create footage that appears to be shot on an iPhone 16 Pro with a deep depth of field, where everything is crisp and clear. A young woman with long, wavy hair stands in a tiled bathroom, her expression one of exaggerated excitement and overwhelming joy. She smiles broadly, covers her mouth, and runs her hands through her hair. Finally, she holds up a shampoo bottle, beaming with satisfaction and delight. The bright lighting creates a jubilant, energetic atmosphere.\n\nDialogue: "Oh my god, what’s the deal?"',
    icon: '✨'
  },
  {
    id: 'seo-blog',
    title: 'SEO Blog Blueprint',
    category: 'Content',
    content: 'Write a comprehensive SEO-optimized blog post about [TOPIC]. Include a hook-driven introduction, use H2 and H3 subheadings, incorporate [KEYWORDS], and end with a strong Call to Action. Maintain a [TONE] tone throughout.',
    icon: '📝'
  },
  {
    id: 'email-sequence',
    title: 'Sales Email Sequence',
    category: 'Marketing',
    content: 'Draft a 3-part email sequence for a new product launch. Email 1: The Problem & Hook. Email 2: The Solution & Benefits. Email 3: The Scarcity & Final Offer. Target audience: [AUDIENCE]. Product: [PRODUCT].',
    icon: '📧'
  },
  {
    id: 'code-review',
    title: 'Technical Code Auditor',
    category: 'Engineering',
    content: 'Review the following [LANGUAGE] code for security vulnerabilities, performance bottlenecks, and adherence to clean code principles. Suggest specific refactors for each issue found.\n\nCode:\n[INSERT CODE HERE]',
    icon: '💻'
  }
];
