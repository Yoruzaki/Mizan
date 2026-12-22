server_tokens off;
access_log off;
client_max_body_size 3m;
location /api/v1/ {
 proxy_pass http://api:3100;
 proxy_set_header Host $host;
 proxy_set_header X-Forwarded-For $remote_addr;
 proxy_set_header X-Forwarded-Proto $scheme;
 proxy_read_timeout 180s;
 proxy_buffering off;
 proxy_request_buffering off;
}
location / { proxy_pass http://web:80; }
