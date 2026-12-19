/**
 * @file blog-tag-page.tsx
 * @description Posts for one tag at `/blog/tags/[tag]`, mounted by
 * `app/blog/tags/[tag]/page.tsx`.
 */
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { BlogCards, BlogHeader, BlogMain, BlogTitle } from '../components/blog';
import { blogAuthors, getPosts, getTagPosts, getTags } from '../lib/blog';
import { blogSource } from '../lib/fumadocs/source';

type TagParams = { tag: string };

export default async function BlogTagPage(props: { params: Promise<TagParams> }) {
  const { tag } = await props.params;
  const result = getTagPosts(getPosts(blogSource.getPages(), blogAuthors), tag);
  if (!result) notFound();

  return (
    <BlogMain>
      <div className="mx-auto flex w-full max-w-(--fd-layout-width) flex-col gap-4 px-4 py-12">
        <BlogHeader>
          <BlogTitle>{result.tag.name}</BlogTitle>
        </BlogHeader>
        <BlogCards posts={result.posts} />
      </div>
    </BlogMain>
  );
}

export function generateStaticParams() {
  return getTags(getPosts(blogSource.getPages())).map((tag) => ({ tag: tag.slug }));
}

export async function generateMetadata(props: { params: Promise<TagParams> }): Promise<Metadata> {
  const { tag } = await props.params;
  const result = getTagPosts(getPosts(blogSource.getPages()), tag);
  if (!result) return { title: 'Tags' };
  return { title: result.tag.name, description: `Blog posts tagged ${result.tag.name}.` };
}
