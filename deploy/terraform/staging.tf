data "twc_dns_zone" "fitlix" {
  name = "fitlix.ru"
}

resource "twc_dns_rr" "staging" {
  zone_id = data.twc_dns_zone.fitlix.id
  name    = "staging"
  type    = "A"
  value   = twc_floating_ip.fitlix.ip
}

resource "twc_dns_rr" "staging_mailpit" {
  zone_id = data.twc_dns_zone.fitlix.id
  name    = "mailpit-staging"
  type    = "A"
  value   = twc_floating_ip.fitlix.ip
}

resource "twc_firewall_rule" "https" {
  firewall_id = twc_firewall.fitlix.id
  direction   = "ingress"
  protocol    = "tcp"
  port        = "443"
  cidr        = "0.0.0.0/0"
}
