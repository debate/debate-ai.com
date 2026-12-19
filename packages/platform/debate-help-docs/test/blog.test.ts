/**
 * Blog helpers: sort posts, resolve authors and tags, and find newer/older
 * neighbours. Pages are stubs — the Fumadocs loader is not needed here.
 */
import { describe, expect, it } from 'vitest';
import {
  blogAuthors,
  findPost,
  getPosts,
  getTagPosts,
  getTags,
  tagSlug,
  type BlogPageType,
} from '../lib/blog';

function page(
  url: string,
  data: {
    title: string;
    description?: string;
    date?: string;
    tags?: string[];
    authors?: string[];
    image?: string;
  },
): BlogPageType {
  return { url, data } as BlogPageType;
}

const pages = [
  page('/blog/older', {
    title: 'Older',
    date: '2026-12-12',
    tags: ['Journal', 'Product'],
    authors: ['debate-ai'],
  }),
  page('/blog/newer', {
    title: 'Newer',
    description: 'Latest',
    date: '2026-12-19',
    tags: ['Announcement', 'Product'],
    authors: ['debate-ai', 'Guest Writer'],
    image: 'https://opengraph.githubassets.com/1/debate/debate-ai.com',
  }),
];

describe('tagSlug', () => {
  it('lowercases and turns spaces into hyphens', () => {
    expect(tagSlug('Announcement')).toBe('announcement');
    expect(tagSlug('Case Writing')).toBe('case-writing');
  });
});

describe('getPosts', () => {
  it('sorts newest first and fills authors and tag URLs', () => {
    const posts = getPosts(pages, blogAuthors);
    expect(posts.map((post) => post.url)).toEqual(['/blog/newer', '/blog/older']);
    expect(posts[0]?.authors[0]).toMatchObject({ name: 'Debate AI', title: 'Product' });
    expect(posts[0]?.authors[1]).toEqual({ name: 'Guest Writer' });
    expect(posts[0]?.tags.map((tag) => tag.url)).toEqual([
      '/blog/tags/announcement',
      '/blog/tags/product',
    ]);
    expect(posts[0]?.image).toContain('opengraph.githubassets.com');
  });
});

describe('findPost', () => {
  it('returns newer and older neighbours in date order', () => {
    const posts = getPosts(pages, blogAuthors);
    expect(findPost(posts, '/blog/newer')).toMatchObject({
      post: { url: '/blog/newer' },
      older: { url: '/blog/older' },
    });
    expect(findPost(posts, '/blog/older')).toMatchObject({
      post: { url: '/blog/older' },
      newer: { url: '/blog/newer' },
    });
    expect(findPost(posts, '/blog/missing')).toBeUndefined();
  });
});

describe('getTags / getTagPosts', () => {
  it('counts tags and lists the posts for a slug', () => {
    const posts = getPosts(pages, blogAuthors);
    const tags = getTags(posts);
    expect(tags[0]).toMatchObject({ slug: 'product', count: 2 });
    expect(getTagPosts(posts, 'product')?.posts).toHaveLength(2);
    expect(getTagPosts(posts, 'announcement')?.posts.map((post) => post.url)).toEqual(['/blog/newer']);
    expect(getTagPosts(posts, 'nope')).toBeUndefined();
  });
});
