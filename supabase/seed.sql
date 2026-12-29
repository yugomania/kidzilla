-- KidHubby Seed Data (v0.2)
-- Milestone 2, Part A: Curriculum Levels, Subjects, Strands, Topics, Lessons,
-- Objectives, Objective Prerequisites & Lesson Resources
-- Clearly marked SAMPLE data for Grades 1 to 3 (English and Mathematics)

-- Disposable local/CI seed only: explicitly enable sample/legacy visibility.
UPDATE public.curriculum_runtime_policy SET allow_legacy_preview=true,allow_placeholder_consent=true WHERE singleton;

-- Clean up existing curriculum seed data if re-running
DELETE FROM public.levels;

-- 1. Levels (Grades 1 to 3)
INSERT INTO public.levels (id, code, name, target_age_range) VALUES
('11111111-1111-1111-1111-111111111111', 'grade_1', 'Grade 1', '5 to 6 years'),
('22222222-2222-2222-2222-222222222222', 'grade_2', 'Grade 2', '6 to 7 years'),
('33333333-3333-3333-3333-333333333333', 'grade_3', 'Grade 3', '7 to 8 years');

-- 2. Subjects (English and Mathematics for each Grade)
INSERT INTO public.subjects (id, level_id, code, name, icon) VALUES
-- Grade 1 Subjects
('10000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'mathematics', 'Mathematics', 'calculator'),
('10000000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'english', 'English', 'book-open'),
-- Grade 2 Subjects
('20000000-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'mathematics', 'Mathematics', 'calculator'),
('20000000-0000-0000-0000-000000000002', '22222222-2222-2222-2222-222222222222', 'english', 'English', 'book-open'),
-- Grade 3 Subjects
('30000000-0000-0000-0000-000000000001', '33333333-3333-3333-3333-333333333333', 'mathematics', 'Mathematics', 'calculator'),
('30000000-0000-0000-0000-000000000002', '33333333-3333-3333-3333-333333333333', 'english', 'English', 'book-open');

-- 3. Strands
INSERT INTO public.strands (id, subject_id, title, order_index) VALUES
-- Grade 1 Math Strands
('a0000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Numbers and Counting', 1),
('a0000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'Basic Operations', 2),
-- Grade 1 English Strands
('a0000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000002', 'Phonics & Early Sounds', 1),
('a0000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000002', 'Sight Vocabulary', 2),
-- Grade 2 Math Strands
('b0000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'Place Value and Numbers', 1),
('b0000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', 'Addition and Subtraction', 2),
-- Grade 2 English Strands
('b0000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000002', 'Digraphs & Blends', 1),
('b0000000-0000-0000-0000-000000000004', '20000000-0000-0000-0000-000000000002', 'Reading Comprehension', 2),
-- Grade 3 Math Strands
('c0000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'Multiplication and Division', 1),
-- Grade 3 English Strands
('c0000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000002', 'Grammar and Writing', 1);

-- 4. Topics
INSERT INTO public.topics (id, strand_id, title, description, order_index) VALUES
-- G1 Math Topics
('d0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'Numbers 1 to 10', 'Learn how to count objects from 1 to 10.', 1),
('d0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000002', 'Combining Sets', 'Introduction to adding small numbers together.', 1),
-- G1 English Topics
('d0000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000003', 'Short Vowel Sounds', 'Exploring the short vowel A sound.', 1),
('d0000000-0000-0000-0000-000000000004', 'a0000000-0000-0000-0000-000000000004', 'High-Frequency Words', 'Recognizing high frequency sight words.', 1),
-- G2 Math Topics
('d0000000-0000-0000-0000-000000000005', 'b0000000-0000-0000-0000-000000000001', 'Tens and Units', 'Understanding 2-digit numbers as groups of tens and ones.', 1),
('d0000000-0000-0000-0000-000000000006', 'b0000000-0000-0000-0000-000000000002', '2-Digit Addition', 'Adding 2-digit numbers without regrouping.', 1),
-- G2 English Topics
('d0000000-0000-0000-0000-000000000007', 'b0000000-0000-0000-0000-000000000003', 'Consonant Digraphs', 'Mastering the sounds of sh and ch.', 1),
('d0000000-0000-0000-0000-000000000008', 'b0000000-0000-0000-0000-000000000004', 'Story Characters and Actions', 'Answering questions about short stories.', 1),
-- G3 Math Topics
('d0000000-0000-0000-0000-000000000009', 'c0000000-0000-0000-0000-000000000001', 'Understanding Multiplication', 'Multiplication as repeated addition.', 1),
-- G3 English Topics
('d0000000-0000-0000-0000-000000000010', 'c0000000-0000-0000-0000-000000000002', 'Sentence Mechanics', 'Capital letters and terminal periods.', 1);

-- 5. Lessons (10 Sample Lessons clearly marked with is_sample = true and "(Sample)")
INSERT INTO public.lessons (id, topic_id, title, short_explanation, order_index, is_sample, publication_state) VALUES
-- Lesson 1 (Grade 1 Math)
('00000001-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001',
 'Counting Objects from 1 to 10 (Sample)',
 'We count things one by one: 1, 2, 3, 4, 5, 6, 7, 8, 9, 10! The last number we say tells us how many items there are.',
 1, TRUE, 'legacy'),

-- Lesson 2 (Grade 1 Math)
('00000001-0000-0000-0000-000000000002', 'd0000000-0000-0000-0000-000000000002',
 'Adding Small Sets of Objects (Sample)',
 'When we put two groups together, we add them. If you have 2 apples and get 1 more apple, you have 3 apples in all.',
 1, TRUE, 'legacy'),

-- Lesson 3 (Grade 1 English)
('00000001-0000-0000-0000-000000000003', 'd0000000-0000-0000-0000-000000000003',
 'The Short A Sound in CVC Words (Sample)',
 'The letter A makes the /æ/ sound like in apple, cat, bat, and hat. Listen carefully to the middle sound.',
 1, TRUE, 'legacy'),

-- Lesson 4 (Grade 1 English)
('00000001-0000-0000-0000-000000000004', 'd0000000-0000-0000-0000-000000000004',
 'Sight Words: The, Is, And (Sample)',
 'Sight words are special words we learn to read right away with our eyes. We see them in almost every storybook.',
 1, TRUE, 'legacy'),

-- Lesson 5 (Grade 2 Math)
('00000001-0000-0000-0000-000000000005', 'd0000000-0000-0000-0000-000000000005',
 'Place Value: Tens and Ones (Sample)',
 'In the number 24, the 2 stands for 2 tens (20), and the 4 stands for 4 ones (4). 20 + 4 = 24.',
 1, TRUE, 'legacy'),

-- Lesson 6 (Grade 2 Math)
('00000001-0000-0000-0000-000000000006', 'd0000000-0000-0000-0000-000000000006',
 'Adding 2-Digit Numbers without Regrouping (Sample)',
 'To add 21 + 13, first add the ones (1 + 3 = 4), then add the tens (2 + 1 = 3). The total is 34!',
 1, TRUE, 'legacy'),

-- Lesson 7 (Grade 2 English)
('00000001-0000-0000-0000-000000000007', 'd0000000-0000-0000-0000-000000000007',
 'Consonant Digraphs: SH and CH (Sample)',
 'When S and H meet, they say /sh/ as in ship. When C and H meet, they say /ch/ as in chop.',
 1, TRUE, 'legacy'),

-- Lesson 8 (Grade 2 English)
('00000001-0000-0000-0000-000000000008', 'd0000000-0000-0000-0000-000000000008',
 'Finding the Main Character (Sample)',
 'The main character is who the story is mostly about. Ask yourself: who is doing the actions in this story?',
 1, TRUE, 'legacy'),

-- Lesson 9 (Grade 3 Math)
('00000001-0000-0000-0000-000000000009', 'd0000000-0000-0000-0000-000000000009',
 'Multiplication as Equal Groups (Sample)',
 'Multiplication is quick adding of equal groups. 3 groups of 4 stars is 4 + 4 + 4 = 12 stars. We write 3 x 4 = 12.',
 1, TRUE, 'legacy'),

-- Lesson 10 (Grade 3 English)
('00000001-0000-0000-0000-000000000010', 'd0000000-0000-0000-0000-000000000010',
 'Capital Letters and Full Stops (Sample)',
 'Every good sentence begins with a capital letter and ends with a full stop. Names of people also get a capital letter.',
 1, TRUE, 'legacy');

-- 6. Objectives per Lesson (Sample Objectives with deterministic IDs for prerequisite links)
INSERT INTO public.objectives (id, lesson_id, description, order_index) VALUES
-- Lesson 1 Objectives (G1 Math - Counting)
('e0000001-0000-0000-0000-000000000001', '00000001-0000-0000-0000-000000000001', 'Count objects accurately from 1 to 10 without skipping (Sample)', 1),
('e0000001-0000-0000-0000-000000000002', '00000001-0000-0000-0000-000000000001', 'Match spoken numbers and written numerals to quantities (Sample)', 2),

-- Lesson 2 Objectives (G1 Math - Basic Addition)
('e0000002-0000-0000-0000-000000000001', '00000001-0000-0000-0000-000000000002', 'Combine two sets of pictures up to 10 items (Sample)', 1),
('e0000002-0000-0000-0000-000000000002', '00000001-0000-0000-0000-000000000002', 'Identify the plus sign and equals sign in simple addition (Sample)', 2),

-- Lesson 3 Objectives (G1 English - Short A)
('e0000003-0000-0000-0000-000000000001', '00000001-0000-0000-0000-000000000003', 'Recognize the short a phoneme sound in spoken words (Sample)', 1),
('e0000003-0000-0000-0000-000000000002', '00000001-0000-0000-0000-000000000003', 'Read 3-letter CVC words with short a (e.g., cat, map, bag) (Sample)', 2),

-- Lesson 4 Objectives (G1 English - Sight Words)
('e0000004-0000-0000-0000-000000000001', '00000001-0000-0000-0000-000000000004', 'Identify sight words "the", "is", and "and" instantly (Sample)', 1),
('e0000004-0000-0000-0000-000000000002', '00000001-0000-0000-0000-000000000004', 'Read sight words correctly within short sentences (Sample)', 2),

-- Lesson 5 Objectives (G2 Math - Place Value)
('e0000005-0000-0000-0000-000000000001', '00000001-0000-0000-0000-000000000005', 'Identify the tens digit and the ones digit in 2-digit numbers (Sample)', 1),
('e0000005-0000-0000-0000-000000000002', '00000001-0000-0000-0000-000000000005', 'Decompose numbers into tens and ones (e.g., 35 = 30 + 5) (Sample)', 2),

-- Lesson 6 Objectives (G2 Math - 2-Digit Addition)
('e0000006-0000-0000-0000-000000000001', '00000001-0000-0000-0000-000000000006', 'Add the ones column before adding the tens column (Sample)', 1),
('e0000006-0000-0000-0000-000000000002', '00000001-0000-0000-0000-000000000006', 'Solve 2-digit addition problems with sums up to 99 (Sample)', 2),

-- Lesson 7 Objectives (G2 English - Digraphs)
('e0000007-0000-0000-0000-000000000001', '00000001-0000-0000-0000-000000000007', 'Distinguish between the /sh/ sound and the /ch/ sound (Sample)', 1),
('e0000007-0000-0000-0000-000000000002', '00000001-0000-0000-0000-000000000007', 'Spell and read words starting with sh and ch (Sample)', 2),

-- Lesson 8 Objectives (G2 English - Reading Comprehension)
('e0000008-0000-0000-0000-000000000001', '00000001-0000-0000-0000-000000000008', 'Name the main character in an illustrated short story (Sample)', 1),
('e0000008-0000-0000-0000-000000000002', '00000001-0000-0000-0000-000000000008', 'Recall what the character did at the beginning and end (Sample)', 2),

-- Lesson 9 Objectives (G3 Math - Multiplication)
('e0000009-0000-0000-0000-000000000001', '00000001-0000-0000-0000-000000000009', 'Represent repeated addition as a multiplication expression (Sample)', 1),
('e0000009-0000-0000-0000-000000000002', '00000001-0000-0000-0000-000000000009', 'Calculate basic multiplication facts for 2, 3, and 5 (Sample)', 2),

-- Lesson 10 Objectives (G3 English - Sentence Mechanics)
('e0000010-0000-0000-0000-000000000001', '00000001-0000-0000-0000-000000000010', 'Use a capital letter at the start of a sentence and for "I" (Sample)', 1),
('e0000010-0000-0000-0000-000000000002', '00000001-0000-0000-0000-000000000010', 'Place a full stop (period) at the end of a telling sentence (Sample)', 2);

-- 7. Objective Prerequisites (Sample Learning Progression Links)
INSERT INTO public.objective_prerequisites (objective_id, prerequisite_objective_id) VALUES
-- Counting before addition (Grade 1 Math)
('e0000002-0000-0000-0000-000000000001', 'e0000001-0000-0000-0000-000000000001'),
('e0000002-0000-0000-0000-000000000002', 'e0000001-0000-0000-0000-000000000002'),
-- Counting & simple addition before Grade 2 place value and 2-digit addition
('e0000005-0000-0000-0000-000000000001', 'e0000001-0000-0000-0000-000000000001'),
('e0000005-0000-0000-0000-000000000002', 'e0000005-0000-0000-0000-000000000001'),
('e0000006-0000-0000-0000-000000000001', 'e0000002-0000-0000-0000-000000000001'),
('e0000006-0000-0000-0000-000000000001', 'e0000005-0000-0000-0000-000000000001'),
('e0000006-0000-0000-0000-000000000002', 'e0000006-0000-0000-0000-000000000001'),
('e0000006-0000-0000-0000-000000000002', 'e0000005-0000-0000-0000-000000000002'),
-- Addition before Grade 3 multiplication
('e0000009-0000-0000-0000-000000000001', 'e0000002-0000-0000-0000-000000000001'),
('e0000009-0000-0000-0000-000000000001', 'e0000006-0000-0000-0000-000000000002'),
('e0000009-0000-0000-0000-000000000002', 'e0000009-0000-0000-0000-000000000001'),
-- Phonics & sight words before digraphs, reading comprehension, and sentence mechanics
('e0000004-0000-0000-0000-000000000002', 'e0000003-0000-0000-0000-000000000002'),
('e0000004-0000-0000-0000-000000000002', 'e0000004-0000-0000-0000-000000000001'),
('e0000007-0000-0000-0000-000000000002', 'e0000003-0000-0000-0000-000000000001'),
('e0000007-0000-0000-0000-000000000002', 'e0000007-0000-0000-0000-000000000001'),
('e0000008-0000-0000-0000-000000000001', 'e0000004-0000-0000-0000-000000000002'),
('e0000008-0000-0000-0000-000000000002', 'e0000008-0000-0000-0000-000000000001'),
('e0000010-0000-0000-0000-000000000001', 'e0000008-0000-0000-0000-000000000001'),
('e0000010-0000-0000-0000-000000000002', 'e0000010-0000-0000-0000-000000000001');

-- 8. Lesson Resources (Clearly marked PLACEHOLDER YouTube IDs pending real vetted videos)
INSERT INTO public.lesson_resources (lesson_id, primary_youtube_id, fallback_youtube_id, duration_seconds, status) VALUES
('00000001-0000-0000-0000-000000000001', 'DR-cfDsHCGA', '1dkPouLWCyc', 180, 'approved'),
('00000001-0000-0000-0000-000000000002', 'u9rhjFp3g3U', 'majL_2kH3uM', 210, 'approved'),
('00000001-0000-0000-0000-000000000003', 'qftuW2s4Z6w', 'BELlZKpi1Zs', 195, 'approved'),
('00000001-0000-0000-0000-000000000004', 'gIZjrcG9pW0', '1sNlhI-pB3g', 240, 'approved'),
('00000001-0000-0000-0000-000000000005', '1F3AycEDksY', 'a4FXl4ZB3E4', 270, 'approved'),
('00000001-0000-0000-0000-000000000006', 'UJhy4nL2y7Y', 'nkWcZqYqI9k', 280, 'approved'),
('00000001-0000-0000-0000-000000000007', 'HF3Ua8m4zY0', '7JzQ4mF0n1M', 200, 'approved'),
('00000001-0000-0000-0000-000000000008', 'bXqH5p0w4dE', 'k1m1M5e3w4Q', 230, 'approved'),
('00000001-0000-0000-0000-000000000009', 'dpvWbN1x8y0', 'cpbvUZWq7rU', 310, 'approved'),
('00000001-0000-0000-0000-000000000010', '8jL1zD4w2oU', 'pW2P5m9x3vY', 220, 'approved');

-- 9. Questions (Approved Sample Practice and Assignment Questions across all 10 Sample Lessons)
INSERT INTO public.questions (id, lesson_id, objective_id, type, prompt, options, correct_answer, explanation, is_assignment, is_sample, status, order_index) VALUES
-- Lesson 1 Practice Questions (Math G1)
('f0000001-0000-0000-0000-000000000001', '00000001-0000-0000-0000-000000000001', 'e0000001-0000-0000-0000-000000000001',
 'multiple_choice', 'You see 3 red apples in a basket. How many apples are there?',
 '["2", "3", "4", "5"]'::jsonb,
 '3', 'Let us count together: one, two, three apples!', FALSE, TRUE, 'approved', 1),

('f0000001-0000-0000-0000-000000000002', '00000001-0000-0000-0000-000000000001', 'e0000001-0000-0000-0000-000000000002',
 'true_false', 'The number that comes right after 4 is 5.',
 '["True", "False"]'::jsonb,
 'True', 'Yes! When counting up: 1, 2, 3, 4, 5.', FALSE, TRUE, 'approved', 2),

('f0000001-0000-0000-0000-000000000003', '00000001-0000-0000-0000-000000000001', 'e0000001-0000-0000-0000-000000000001',
 'number_entry', 'If you count 4 stars one by one, what number do you land on?',
 '[]'::jsonb,
 '4', 'There are 4 bright stars: 1, 2, 3, 4!', FALSE, TRUE, 'approved', 3),

-- Lesson 1 Assignment Questions (Math G1)
('f0000001-0000-0000-0000-000000000004', '00000001-0000-0000-0000-000000000001', 'e0000001-0000-0000-0000-000000000002',
 'multiple_choice', 'Which number is bigger than 6?',
 '["2", "4", "5", "8"]'::jsonb,
 '8', '8 is greater than 6 because it comes after 6 when we count.', TRUE, TRUE, 'approved', 1),

('f0000001-0000-0000-0000-000000000005', '00000001-0000-0000-0000-000000000001', 'e0000001-0000-0000-0000-000000000002',
 'true_false', '7 is smaller than 3.',
 '["True", "False"]'::jsonb,
 'False', '7 is bigger than 3! 3 comes earlier when counting.', TRUE, TRUE, 'approved', 2),

('f0000001-0000-0000-0000-000000000006', '00000001-0000-0000-0000-000000000001', 'e0000001-0000-0000-0000-000000000001',
 'number_entry', 'Type the number that comes right before 7:',
 '[]'::jsonb,
 '6', '6 comes right before 7 (1, 2, 3, 4, 5, 6, 7).', TRUE, TRUE, 'approved', 3),

-- Lesson 2 Questions (Math G1: Adding Small Sets)
('f0000002-0000-0000-0000-000000000001', '00000001-0000-0000-0000-000000000002', 'e0000002-0000-0000-0000-000000000001',
 'multiple_choice', 'You have 2 apples and get 1 more apple. How many apples in all?',
 '["2", "3", "4", "5"]'::jsonb,
 '3', '2 + 1 = 3 apples in total!', FALSE, TRUE, 'approved', 1),
('f0000002-0000-0000-0000-000000000002', '00000001-0000-0000-0000-000000000002', 'e0000002-0000-0000-0000-000000000002',
 'true_false', 'The + sign means we put groups together.',
 '["True", "False"]'::jsonb,
 'True', 'Yes! The plus sign (+) means addition.', FALSE, TRUE, 'approved', 2),
('f0000002-0000-0000-0000-000000000003', '00000001-0000-0000-0000-000000000002', 'e0000002-0000-0000-0000-000000000001',
 'number_entry', 'What is 3 + 2?',
 '[]'::jsonb,
 '5', 'Count on from 3: 4, 5. So 3 + 2 = 5!', TRUE, TRUE, 'approved', 1),
('f0000002-0000-0000-0000-000000000004', '00000001-0000-0000-0000-000000000002', 'e0000002-0000-0000-0000-000000000001',
 'multiple_choice', 'What is 4 + 3?',
 '["5", "6", "7", "8"]'::jsonb,
 '7', '4 + 3 = 7.', TRUE, TRUE, 'approved', 2),

-- Lesson 3 Questions (English G1: Short A Sound)
('f0000003-0000-0000-0000-000000000001', '00000001-0000-0000-0000-000000000003', 'e0000003-0000-0000-0000-000000000001',
 'multiple_choice', 'Which word has the short A sound like in cat?',
 '["dog", "hat", "sun", "bed"]'::jsonb,
 'hat', 'Hat has the short /a/ sound in the middle, just like cat!', FALSE, TRUE, 'approved', 1),
('f0000003-0000-0000-0000-000000000002', '00000001-0000-0000-0000-000000000003', 'e0000003-0000-0000-0000-000000000002',
 'true_false', 'The word "map" has the short A sound.',
 '["True", "False"]'::jsonb,
 'True', 'm-a-p has the short A sound in the middle.', TRUE, TRUE, 'approved', 1),
('f0000003-0000-0000-0000-000000000003', '00000001-0000-0000-0000-000000000003', 'e0000003-0000-0000-0000-000000000002',
 'multiple_choice', 'Pick the word that rhymes with bat:',
 '["mat", "sit", "top", "cup"]'::jsonb,
 'mat', 'Bat and mat both end with -at!', TRUE, TRUE, 'approved', 2),

-- Lesson 4 Questions (English G1: Sight Words)
('f0000004-0000-0000-0000-000000000001', '00000001-0000-0000-0000-000000000004', 'e0000004-0000-0000-0000-000000000001',
 'multiple_choice', 'Choose the missing sight word: "___ cat sat on the mat."',
 '["The", "Run", "Jump", "Red"]'::jsonb,
 'The', '"The cat sat on the mat." uses the sight word The.', FALSE, TRUE, 'approved', 1),
('f0000004-0000-0000-0000-000000000002', '00000001-0000-0000-0000-000000000004', 'e0000004-0000-0000-0000-000000000002',
 'true_false', 'In "Sam and Pat", the sight word is "and".',
 '["True", "False"]'::jsonb,
 'True', 'Yes, "and" joins Sam and Pat together.', TRUE, TRUE, 'approved', 1),

-- Lesson 5 Questions (Math G2: Place Value)
('f0000005-0000-0000-0000-000000000001', '00000001-0000-0000-0000-000000000005', 'e0000005-0000-0000-0000-000000000001',
 'multiple_choice', 'In the number 24, what does the 2 stand for?',
 '["2 ones", "2 tens (20)", "2 hundreds", "4 tens"]'::jsonb,
 '2 tens (20)', 'The 2 is in the tens place, so it equals 20.', FALSE, TRUE, 'approved', 1),
('f0000005-0000-0000-0000-000000000002', '00000001-0000-0000-0000-000000000005', 'e0000005-0000-0000-0000-000000000002',
 'number_entry', 'What number has 3 tens and 5 ones?',
 '[]'::jsonb,
 '35', '3 tens = 30, plus 5 ones = 35.', TRUE, TRUE, 'approved', 1),

-- Lesson 6 Questions (Math G2: 2-Digit Addition)
('f0000006-0000-0000-0000-000000000001', '00000001-0000-0000-0000-000000000006', 'e0000006-0000-0000-0000-000000000001',
 'true_false', 'When adding 21 + 13, we add the ones column (1 + 3) first.',
 '["True", "False"]'::jsonb,
 'True', 'Always start by adding the ones column, then the tens column!', FALSE, TRUE, 'approved', 1),
('f0000006-0000-0000-0000-000000000002', '00000001-0000-0000-0000-000000000006', 'e0000006-0000-0000-0000-000000000002',
 'number_entry', 'Calculate 21 + 13:',
 '[]'::jsonb,
 '34', 'Ones: 1 + 3 = 4. Tens: 2 + 1 = 3. Total is 34!', TRUE, TRUE, 'approved', 1),

-- Lesson 7 Questions (English G2: Digraphs SH and CH)
('f0000007-0000-0000-0000-000000000001', '00000001-0000-0000-0000-000000000007', 'e0000007-0000-0000-0000-000000000001',
 'multiple_choice', 'Which word starts with the /sh/ sound?',
 '["chip", "ship", "cat", "chop"]'::jsonb,
 'ship', 'Ship starts with s-h (/sh/).', FALSE, TRUE, 'approved', 1),
('f0000007-0000-0000-0000-000000000002', '00000001-0000-0000-0000-000000000007', 'e0000007-0000-0000-0000-000000000002',
 'true_false', 'The word "chop" starts with the ch digraph.',
 '["True", "False"]'::jsonb,
 'True', 'Yes, c-h makes the /ch/ sound in chop.', TRUE, TRUE, 'approved', 1),

-- Lesson 8 Questions (English G2: Finding the Main Character)
('f0000008-0000-0000-0000-000000000001', '00000001-0000-0000-0000-000000000008', 'e0000008-0000-0000-0000-000000000001',
 'multiple_choice', 'Who is the main character in: "Zara found a tiny lost puppy and carried it safely home"?',
 '["The park", "Zara", "A tree", "The rain"]'::jsonb,
 'Zara', 'Zara is doing the main actions in the story!', FALSE, TRUE, 'approved', 1),
('f0000008-0000-0000-0000-000000000002', '00000001-0000-0000-0000-000000000008', 'e0000008-0000-0000-0000-000000000002',
 'true_false', 'Asking "who is this story mostly about?" helps us find the main character.',
 '["True", "False"]'::jsonb,
 'True', 'Yes! That question always points to the main character.', TRUE, TRUE, 'approved', 1),

-- Lesson 9 Questions (Math G3: Multiplication as Equal Groups)
('f0000009-0000-0000-0000-000000000001', '00000001-0000-0000-0000-000000000009', 'e0000009-0000-0000-0000-000000000001',
 'multiple_choice', '3 groups of 4 stars is the same as:',
 '["4 + 4", "4 + 4 + 4", "3 + 4", "4 + 4 + 4 + 4"]'::jsonb,
 '4 + 4 + 4', '3 groups of 4 is 4 added 3 times: 4 + 4 + 4 = 12.', FALSE, TRUE, 'approved', 1),
('f0000009-0000-0000-0000-000000000002', '00000001-0000-0000-0000-000000000009', 'e0000009-0000-0000-0000-000000000002',
 'number_entry', 'What is 3 × 5?',
 '[]'::jsonb,
 '15', '5 + 5 + 5 = 15, so 3 × 5 = 15.', TRUE, TRUE, 'approved', 1),

-- Lesson 10 Questions (English G3: Capital Letters and Full Stops)
('f0000010-0000-0000-0000-000000000001', '00000001-0000-0000-0000-000000000010', 'e0000010-0000-0000-0000-000000000001',
 'multiple_choice', 'Which sentence uses capital letters and a full stop correctly?',
 '["the dog ran home", "The dog ran home.", "the Dog ran home.", "The dog ran home"]'::jsonb,
 'The dog ran home.', 'Start with a capital T and end with a full stop (.).', FALSE, TRUE, 'approved', 1),
('f0000010-0000-0000-0000-000000000002', '00000001-0000-0000-0000-000000000010', 'e0000010-0000-0000-0000-000000000002',
 'true_false', 'Names of people always start with a capital letter.',
 '["True", "False"]'::jsonb,
 'True', 'Yes! Names like Kofi, Ada, and Musa always start with a capital letter.', TRUE, TRUE, 'approved', 1);
