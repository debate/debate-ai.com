/**
 * @file blog-index.tsx
 * @description Post list at `/blog`, mounted by `app/blog/page.tsx`.
 */
import Link from 'fumadocs-core/link';
import { BlogCards, BlogMain } from '../components/blog';
import { blogAuthors, getPosts } from '../lib/blog';
import { blogSource } from '../lib/fumadocs/source';
import { BLOG_BASE_PATH } from '../lib/fumadocs/base-path';

export const metadata = {
  title: 'Blog',
  description: 'Product notes from Debate AI.',
};

export default function BlogIndexPage() {
  const posts = getPosts(blogSource.getPages(), blogAuthors);

  return (
    <BlogMain>
      <div className="mx-auto flex w-full max-w-(--fd-layout-width) flex-col gap-6 px-4 py-12">
        <div className="flex flex-row flex-wrap items-end justify-between gap-2">
          <h1 className="text-2xl font-semibold">Blog</h1>
          <Link href={`${BLOG_BASE_PATH}/tags`} className="text-sm text-fd-muted-foreground hover:text-fd-accent-foreground">
            All tags
          </Link>
        </div>
        <BlogCards posts={posts} />
      </div>
    </BlogMain>
  );
}
