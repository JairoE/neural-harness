CREATE TABLE repository_search_cache (
  query TEXT NOT NULL,
  page INTEGER NOT NULL,
  data TEXT NOT NULL CHECK(json_valid(data)),
  PRIMARY KEY(query,page)
);
