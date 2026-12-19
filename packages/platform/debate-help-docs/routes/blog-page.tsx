/**
 * @file blog-page.tsx
 * @description One blog post at `/blog/[slug]`, mounted by `app/blog/[slug]/page.tsx`.
 */
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { blogAuthors, findPost, getPosts } from '../lib/blog';
import { blogSource } from '../lib/fumadocs/source';
import { BLOG_BASE_PATH } from '../lib/fumadocs/base-path';
import { getMDXComponents } from '../mdx-components';
import {
  BlogAuthors,
  BlogBackLink,
  BlogBody,
  BlogDate,
  BlogDescription,
  BlogHeader,
  BlogPage,
  BlogPostNav,
  BlogTags,
  BlogTitle,
} from '../components/blog';

type BlogParams = { slug: string };

async function loadPost(page: NonNullable<ReturnType<typeof blogSource.getPage>>) {
  const data = page.data as typeof page.data & {
    load?: () => Promise<{ body: typeof page.data.body; toc: typeof page.data.toc }>;
    body?: typeof page.data.body;
    toc?: typeof page.data.toc;
  };
  if (typeof data.load === 'function') return data.load();
  return { body: data.body, toc: data.toc };
}

export default async function BlogPostPage(props: { params: Promise<BlogParams> }) {
  const { slug } = await props.params;
  const page = blogSource.getPage([slug]);
  const found = page && findPost(getPosts(blogSource.getPages(), blogAuthors), page.url);
  if (!page || !found) notFound();

  const { post, newer, older } = found;
  const loaded = await loadPost(page);
  const MDX = loaded.body;
  if (!MDX) notFound();

  return (
    <BlogPage toc={loaded.toc}>
      <BlogHeader>
        <BlogBackLink href={BLOG_BASE_PATH} />
        <BlogTitle>{post.title}</BlogTitle>
        <BlogDescription>{post.description}</BlogDescription>
        <BlogAuthors authors={post.authors} />
        <BlogTags tags={post.tags} />
        {post.date && <BlogDate date={post.date} />}
      </BlogHeader>
      <BlogBody>
        <MDX components={getMDXComponents()} />
      </BlogBody>
      <BlogPostNav newer={newer} older={older} />
    </BlogPage>
  );
}

export function generateStaticParams() {
  return blogSource.getPages().map((page) => ({ slug: page.slugs[0] }));
}

export async function generateMetadata(props: { params: Promise<BlogParams> }): Promise<Metadata> {
  const { slug } = await props.params;
  const page = blogSource.getPage([slug]);
  if (!page) return { title: 'Blog' };
  return {
    title: page.data.title,
    description: page.data.description,
  };
}
