UPDATE rides r
SET stops = (
  SELECT COALESCE(
    jsonb_agg(
      jsonb_set(
        CASE
          WHEN s.stop ? 'id' THEN s.stop
          ELSE s.stop || jsonb_build_object(
            'id', gen_random_uuid()::text
          )
        END,
        '{visited_at}',
        COALESCE(s.stop->'visited_at', 'null'::jsonb),
        true
      )
      ORDER BY s.ordinality
    ),
    '[]'::jsonb
  )
  FROM jsonb_array_elements(
    COALESCE(r.stops, '[]'::jsonb)
  ) WITH ORDINALITY AS s(stop, ordinality)
)
WHERE jsonb_typeof(COALESCE(r.stops, '[]'::jsonb)) = 'array';