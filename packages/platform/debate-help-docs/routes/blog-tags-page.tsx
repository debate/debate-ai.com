/**
 * @file blog-tags-page.tsx
 * @description Tag index at `/blog/tags`, mounted by `app/blog/tags/page.tsx`.
 */
import { BlogHeader, BlogMain, BlogTagCards, BlogTitle } from '../components/blog';
import { getPosts, getTags } from '../lib/blog';
import { blogSource } from '../lib/fumadocs/source';

export const metadata = {
  title: 'Tags',
  description: 'Blog posts by tag.',
};

export default function BlogTagsPage() {
  const tags = getTags(getPosts(blogSource.getPages()));

  return (
    <BlogMain>
      <div className="mx-auto flex w-full max-w-(--fd-layout-width) flex-col gap-4 px-4 py-12">
        <BlogHeader>
          <BlogTitle>All Tags</BlogTitle>
        </BlogHeader>
        <BlogTagCards tags={tags} />
      </div>
    </BlogMain>
  );
}
