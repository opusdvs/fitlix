# Публичный HTTP попадает только на отдельный порт перенаправления Caddy.
resource "twc_firewall_rule" "http" {
  firewall_id = twc_firewall.fitlix.id
  direction   = "ingress"
  protocol    = "tcp"
  port        = "80"
  cidr        = "0.0.0.0/0"
}
