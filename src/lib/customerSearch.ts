import type { Customer, CustomerPerson, Vehicle } from '../types';

export function searchCustomerVehicles(customers: Customer[], people: CustomerPerson[], vehicles: Vehicle[], term: string) {
  const query = term.trim().toLowerCase();
  const compact = (value: string) => value.toLowerCase().replace(/[\s()+-]/g, '');
  const compactQuery = compact(query);
  const matches = (value: string) => value.toLowerCase().includes(query);
  const matchesNumber = (value: string) => Boolean(compactQuery && compact(value).includes(compactQuery));
  const contactsByAccount = new Map<string, CustomerPerson[]>();
  const vehiclesByAccount = new Map<string, Vehicle[]>();
  for (const person of people) {
    if (!person.isActive) continue;
    const group = contactsByAccount.get(person.customerId) ?? [];
    group.push(person);
    contactsByAccount.set(person.customerId, group);
  }
  for (const vehicle of vehicles) {
    if (!vehicle.customerRefId) continue;
    const group = vehiclesByAccount.get(vehicle.customerRefId) ?? [];
    group.push(vehicle);
    vehiclesByAccount.set(vehicle.customerRefId, group);
  }

  return customers.flatMap(customer => {
    const name = customer.companyName || customer.name;
    const people = contactsByAccount.get(customer.id) ?? [];
    const primary = people.find(person => person.id === customer.primaryContactId);
    const matchedContact = query ? people.find(person => matches(person.name) || matchesNumber(person.phone || '')) : undefined;
    const accountMatch = matches(name) || matches(customer.customerCode) || matchesNumber(customer.phone || '');
    const accountVehicles = vehiclesByAccount.get(customer.id) ?? [];
    const rows: (Vehicle | null)[] = accountVehicles.length ? accountVehicles : [null];
    const priority = name.toLowerCase() === query || customer.customerCode.toLowerCase() === query ? 0 : 1;
    return rows.filter(vehicle => accountMatch || matchedContact || (vehicle && matchesNumber(vehicle.plateNumber)))
      .map(vehicle => ({ customer, vehicle, contact: matchedContact || primary, priority }));
  }).sort((a, b) => a.priority - b.priority).slice(0, 20);
}
