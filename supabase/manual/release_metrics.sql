-- Read-only totals. Keep the output private. Skip the second query if
-- pg_stat_statements is unavailable or installed in a different schema.
select now() as sampled_at, current_setting('server_version') as server_version,
       pg_database_size(current_database()) as database_bytes,
       (select count(*) from storage.buckets) as bucket_count,
       (select count(*) from storage.buckets where public) as public_buckets,
       count(*) as objects, count(*) filter(where coalesce(metadata->>'size','') !~ '^[0-9]+$') as unknown_sizes,
       coalesce(sum(case when metadata->>'size' ~ '^[0-9]+$' then (metadata->>'size')::bigint end),0) as object_bytes
from storage.objects;

-- Cumulative top-level SQL statistics. These are not page requests, unique
-- visitors, or end-to-end latencies. Never reset shared production stats.
select pg_get_userbyid(userid) as db_role, (select stats_reset from extensions.pg_stat_statements_info) as since,
       sum(calls) as calls,round((sum(total_exec_time)/nullif(sum(calls),0))::numeric,3) as weighted_avg_ms,
       round(max(max_exec_time)::numeric,2) as maximum_ms
from extensions.pg_stat_statements
where dbid=(select oid from pg_database where datname=current_database())
  and toplevel and pg_get_userbyid(userid) in ('anon','authenticated','service_role')
group by 1;
