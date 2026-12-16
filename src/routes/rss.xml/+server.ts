import { render } from 'svelte/server';
import type { Component } from 'svelte';

// the feed is rendered to a static rss.xml at build time
export const prerender = true;

const SITE_URL = 'https://tristanfr.com';

interface Frontmatter {
	title: string;
	description: string;
	date: Date | string;
	slug: string;
}

const articles = import.meta.glob<{ default: Component; metadata: Frontmatter }>(
	'../article/*/+page.svx',
	{ eager: true }
);

function escapeXml(value: string): string {
	return value
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&apos;');
}

function toCdata(html: string): string {
	// xml 1.0 forbids most control chars (e.g. the literal ESC codes in the
	// deno post's code blocks) even inside cdata sections
	// eslint-disable-next-line no-control-regex -- matching control characters is the point here
	const sanitized = html.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
	// ]]> cannot appear inside a CDATA section, so split the section there
	return `<![CDATA[${sanitized.replaceAll(']]>', ']]]]><![CDATA[>')}]]>`;
}

function pubDate(date: Date | string): string {
	return new Date(date).toUTCString();
}

export function GET() {
	const posts = Object.values(articles).sort(
		(a, b) => new Date(b.metadata.date).getTime() - new Date(a.metadata.date).getTime()
	);

	const items = posts.map(({ default: Article, metadata }) => {
		const url = `${SITE_URL}/article/${metadata.slug}/`;

		// render the whole article into the feed. fall back to just the
		// description if anything in the article fails to render server-side.
		let content: string;
		try {
			content = render(Article).body;
		} catch {
			content = `<p>${escapeXml(metadata.description)}</p>`;
		}

		return `
		<item>
			<title>${escapeXml(metadata.title)}</title>
			<description>${toCdata(content)}</description>
			<link>${url}</link>
			<guid isPermaLink="true">${url}</guid>
			<pubDate>${pubDate(metadata.date)}</pubDate>
		</item>`;
	});

	const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
	<channel>
		<title>tristan</title>
		<link>${SITE_URL}/</link>
		<description>i love ferrets. here are things i have written.</description>
		<language>en</language>
		<lastBuildDate>${pubDate(new Date())}</lastBuildDate>
		<atom:link href="${SITE_URL}/rss.xml" rel="self" type="application/rss+xml" />${items.join('')}
	</channel>
</rss>
`;

	return new Response(xml, {
		headers: {
			'Content-Type': 'application/rss+xml; charset=utf-8'
		}
	});
}
