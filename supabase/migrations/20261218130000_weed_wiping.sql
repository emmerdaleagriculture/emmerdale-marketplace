-- ============================================================================
-- Weed wiping joins the services table.
--
-- Tom (2026-12-18). Lanes Farm offers weed wiping: weedkiller wiped onto
-- rushes, thistles, docks or bracken standing above the grass, which is left
-- untouched. Not the same job as Spraying (a boom over everything) and needs
-- its own machine. No job so far has asked for it, so this is tickable, not
-- advertised.
--
-- listed = false, priced by area. Ticked only for Lanes Farm, NOT through
-- sq_backfill_new_services: that would tick it for every all-service tractor
-- firm and send wiping jobs to them alongside the one with a wiper. Where
-- nobody covering a county ticks it, the job still goes to everyone.
--
-- The keyword labeller learns it. Re-states the 20261217210000 body with those
-- lines added.
-- ============================================================================

insert into services (name, area_priced, listed) values
  ('Weed wiping', true, false)
on conflict (name) do nothing;

update contractors k
   set services = (select array_agg(distinct x order by x)
                     from unnest(coalesce(k.services, '{}'::int[]) ||
                       (select array_agg(id) from services where name = 'Weed wiping')) as t(x))
 where k.id = '3153a1c8-8c11-4ce6-bdbb-ad34b4bf7c11';

create or replace function service_label_from_text(p_text text) returns text
language sql immutable set search_path = public as $$
  select p.label
    from (values
    ('flail collect',   'Flail collecting'),
    ('flail',           'Flailing'),
    ('hedge',           'Hedge cutting'),
    ('topping',         'Paddock topping'),
    ('topped',          'Paddock topping'),
    ('top the',         'Paddock topping'),
    ('mole plough',     'Mole ploughing'),
    ('stone bury',      'Stone burying'),
    ('rotavat',         'Rotavating'),
    ('rotivat',         'Rotavating'),
    ('harrow',          'Harrowing'),
    ('rolling',         'Rolling'),
    ('rolled',          'Rolling'),
    ('overseed',        'Overseeding'),
    ('reseed',          'Overseeding'),
    ('seeding',         'Overseeding'),
    ('fertilis',        'Fertiliser application'),
    ('fertiliz',        'Fertiliser application'),
    ('spray',           'Spraying'),
    ('weed',            'Weed control'),
    ('thistle',         'Weed control'),
    ('ragwort',         'Weed control'),
    ('nettle',          'Weed control'),
    ('bracken',         'Weed control'),
    -- 20261218130000. A weed wiper, or wiping the weeds it is used on. 'weed
    -- wip' starts where 'weed' does and is longer, so it wins the tie. Not
    -- bare 'wipe' or 'wiper'.
    ('weed wip',        'Weed wiping'),
    ('weed-wip',        'Weed wiping'),
    ('weedwip',         'Weed wiping'),
    ('rush wip',        'Weed wiping'),
    ('contact wiper',   'Weed wiping'),
    ('wipe the rush',   'Weed wiping'),
    ('wipe rush',       'Weed wiping'),
    ('wiping rush',     'Weed wiping'),
    ('wiping the rush', 'Weed wiping'),
    ('wipe the thistle','Weed wiping'),
    ('wiping thistle',  'Weed wiping'),
    ('wiping the thistle','Weed wiping'),
    ('wipe the weeds',  'Weed wiping'),
    ('mowing',          'Finish mowing'),
    ('mown',            'Finish mowing'),
    -- 20261021190000. Spreading before the bare stems: "muck spreading" and
    -- "spread muckheap" are both at the earliest position with 'muck', and the
    -- longer pattern wins the tie. A heap taken away or cleared is removal;
    -- a heap with no verb is closer to spreading than to sweeping. Not bare
    -- 'slurry': it is liquid, goes on by tanker, and "slurry pit" is yard work.
    ('muck heap remov', 'Muck heap removal'),
    ('muck heap clear', 'Muck heap removal'),
    ('muck heap taken', 'Muck heap removal'),
    ('muckheap remov',  'Muck heap removal'),
    ('manure heap remov','Muck heap removal'),
    ('muck removal',    'Muck heap removal'),
    ('manure removal',  'Muck heap removal'),
    ('remove the muck', 'Muck heap removal'),
    ('remove muck',     'Muck heap removal'),
    ('clear the muck heap','Muck heap removal'),
    ('clear muck heap', 'Muck heap removal'),
    ('muck away',       'Muck heap removal'),
    ('muck spread',     'Muck spreading'),
    ('spread muck',     'Muck spreading'),
    ('spreading muck',  'Muck spreading'),
    ('spread the muck', 'Muck spreading'),
    ('manure spread',   'Muck spreading'),
    ('spread manure',   'Muck spreading'),
    ('spreading manure','Muck spreading'),
    ('spread the manure','Muck spreading'),
    ('dung spread',     'Muck spreading'),
    ('spread my muck',  'Muck spreading'),
    ('spread our muck', 'Muck spreading'),
    ('spread horse muck','Muck spreading'),
    ('spread the horse muck','Muck spreading'),
    ('muck needs spread','Muck spreading'),
    ('muck to be spread','Muck spreading'),
    ('manure to be spread','Muck spreading'),
    ('farmyard manure', 'Muck spreading'),
    ('muck heap',       'Muck spreading'),
    ('muckheap',        'Muck spreading'),
    ('manure heap',     'Muck spreading'),
    -- 20261105130000. Leaf, acorn and sycamore-seed clearing ahead of the
    -- bare 'muck': "sweep the acorns, and the muck too" is a paddock sweep.
    -- Not bare 'sycamore' ("fell two sycamores" is felling) and not bare
    -- 'leaves' ("the topper leaves clumps").
    ('paddock sweep',   'Paddock sweeping'),
    ('acorn',           'Paddock sweeping'),
    ('sycamore seed',   'Paddock sweeping'),
    ('sycamore helicopter','Paddock sweeping'),
    ('leaf sweep',      'Paddock sweeping'),
    ('leaf clear',      'Paddock sweeping'),
    ('leaf collect',    'Paddock sweeping'),
    ('leaf fall',       'Paddock sweeping'),
    ('fallen leaves',   'Paddock sweeping'),
    ('sweep leaves',    'Paddock sweeping'),
    ('sweep up leaves', 'Paddock sweeping'),
    ('sweep the leaves','Paddock sweeping'),
    ('sweeping leaves', 'Paddock sweeping'),
    ('clear leaves',    'Paddock sweeping'),
    ('clear the leaves','Paddock sweeping'),
    ('muck',            'Manure sweeping'),
    ('manure',          'Manure sweeping'),
    ('dung',            'Manure sweeping'),
    ('haylage',         'Hay, straw & haylage'),
    ('straw',           'Hay, straw & haylage'),
    ('bale',            'Hay, straw & haylage'),
    ('hay',             'Hay, straw & haylage'),
    -- 'ditch' before 'clearance': "ditch clearance" is a ditch, and the
    -- earliest-mention rule would otherwise let the longer word win.
    ('ditch',           'Ditch clearance'),
    ('clearance',       'Land clearance'),
    ('fencing',         'Fencing'),
    ('fence',           'Fencing'),
    ('post and rail',   'Fencing'),
    ('stock netting',   'Fencing'),
    ('tractor hire',    'Tractor hire (events)'),
    ('renovat',         'Paddock renovation'),
    -- 20261110120000. "Mini digger" starts before the bare 'digger' inside it,
    -- so it wins on position. "Dig a trench for the water pipe" is Trenching
    -- because the trench is said first. Not bare 'pipe' ("the drain pipe under the
    -- gateway is blocked" is ditch work) and not bare 'drain'.
    ('mini digger',     'Mini digger work'),
    ('mini-digger',     'Mini digger work'),
    ('micro digger',    'Mini digger work'),
    ('mini excavator',  'Mini digger work'),
    ('micro excavator', 'Mini digger work'),
    ('trench',          'Trenching'),
    ('pipe lay',        'Pipe laying'),
    ('pipe-lay',        'Pipe laying'),
    ('pipelay',         'Pipe laying'),
    ('lay pipe',        'Pipe laying'),
    ('lay a pipe',      'Pipe laying'),
    ('lay the pipe',    'Pipe laying'),
    ('laying pipe',     'Pipe laying'),
    ('laying a pipe',   'Pipe laying'),
    ('laying the pipe', 'Pipe laying'),
    ('water pipe',      'Pipe laying'),
    ('water main',      'Pipe laying'),
    ('alkathene',       'Pipe laying'),
    ('mdpe',            'Pipe laying'),
    ('drainage pipe',   'Pipe laying'),
    -- The machinery and forestry services (20260923120000).
    ('mulch',           'Fixed tooth mulching'),
    ('mounding',        'Mounding'),
    ('excavat',         'Excavator work'),
    ('digger',          'Excavator work'),
    ('grading',         'Road grading'),
    ('trailer',         'Trailer work'),
    -- 20260924120000.
    -- Not bare 'lime': "limestone" (a track, a shelter floor) is not lime
    -- spreading, and two real jobs said exactly that.
    ('liming',          'Lime spreading'),
    ('lime spread',     'Lime spreading'),
    ('spread lime',     'Lime spreading'),
    ('spreading lime',  'Lime spreading'),
    ('ag lime',         'Lime spreading'),
    ('agricultural lime','Lime spreading'),
    ('lime the',        'Lime spreading'),
    ('lime on',         'Lime spreading'),
    ('felling',         'Tree felling & chipping'),
    ('fell the',        'Tree felling & chipping'),
    ('chipping',        'Tree felling & chipping'),
    ('chipper',         'Tree felling & chipping'),
    ('subsoil',         'Sub-soiling'),
    ('sub-soil',        'Sub-soiling'),
    ('sub soil',        'Sub-soiling'),
    ('scarif',          'Scarifying'),
    -- 20261011180000. "Fell the ash and grind the stump" is felling: the
    -- earliest mention wins, and felling is said first.
    ('stump',           'Stump grinding'),
    ('log split',       'Mobile log splitting'),
    ('logs split',      'Mobile log splitting'),
    ('split logs',      'Mobile log splitting'),
    ('splitting logs',  'Mobile log splitting'),
    ('split the logs',  'Mobile log splitting'),
    ('split some logs', 'Mobile log splitting'),
    ('split into logs', 'Mobile log splitting'),
    ('firewood',        'Mobile log splitting'),
    -- 20261217170000, the drone services. 'forestry mulch' and 'forestry
    -- mound' are spelled out so the bare 'forestry' (same position, shorter)
    -- does not take them from Fixed tooth mulching and Mounding. "Spray the
    -- vineyard" stays Spraying: the earliest mention wins.
    ('polytunnel',      'Polytunnel cleaning & shading'),
    ('poly tunnel',     'Polytunnel cleaning & shading'),
    ('poly-tunnel',     'Polytunnel cleaning & shading'),
    ('glasshouse',      'Glasshouse cleaning & shading'),
    ('glass house',     'Glasshouse cleaning & shading'),
    ('greenhouse',      'Glasshouse cleaning & shading'),
    ('solar panel',     'Solar panel cleaning'),
    ('solar array',     'Solar panel cleaning'),
    ('solar farm',      'Solar panel cleaning'),
    ('pv panel',        'Solar panel cleaning'),
    ('forestry mulch',  'Fixed tooth mulching'),
    ('forestry mound',  'Mounding'),
    ('forestry',        'Forestry work'),
    ('heavy lift',      'Drone heavy lift'),
    ('heavy-lift',      'Drone heavy lift'),
    ('drone lift',      'Drone heavy lift'),
    ('vineyard',        'Vineyard spraying'),
    ('peatland',        'Peatland restoration'),
    ('peat bog',        'Peatland restoration'),
    ('peat restor',     'Peatland restoration'),
    ('blanket bog',     'Peatland restoration'),
    ('sphagnum',        'Peatland restoration'),
    -- 20261217210000. Building verbs or named building types only.
    ('shed build',      'Shed & shelter building'),
    ('build a shed',    'Shed & shelter building'),
    ('build a new shed','Shed & shelter building'),
    ('erect a shed',    'Shed & shelter building'),
    ('new shed',        'Shed & shelter building'),
    ('build a barn',    'Shed & shelter building'),
    ('pole barn',       'Shed & shelter building'),
    ('steel frame build','Shed & shelter building'),
    ('portal frame',    'Shed & shelter building'),
    ('agricultural building','Shed & shelter building'),
    ('build a field shelter','Shed & shelter building'),
    ('new field shelter','Shed & shelter building'),
    ('field shelter built','Shed & shelter building'),
    ('build a stable',  'Shed & shelter building'),
    ('stable block',    'Shed & shelter building'),
    ('build stables',   'Shed & shelter building')
    ) as p(pat, label)
   where p_text is not null
     and p_text ilike '%' || p.pat || '%'
   order by position(lower(p.pat) in lower(p_text)), length(p.pat) desc
   limit 1
$$;
