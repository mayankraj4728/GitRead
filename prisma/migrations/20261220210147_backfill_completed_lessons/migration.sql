-- Lessons already read to the end before completion tracking existed count
-- as completed (Markdown + notebook files only, matching src/lib/lessons.ts).
UPDATE "ReadingProgress"
SET "completedAt" = "updatedAt"
WHERE "completedAt" IS NULL
  AND "scrollPct" >= 0.95
  AND LOWER("filePath") ~ '\.(md|mdx|markdown|ipynb)$';
